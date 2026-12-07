'use server';

import { getSupabaseAdmin } from '@/lib/supabase';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getAdminUser } from '@/lib/auth';
import { uploadSalesInvoiceDoc, deleteSalesInvoiceDoc } from '@/lib/db/sales';
import { uploadReceiptImage, findDuplicatePurchase } from '@/lib/db/expenses';
import { getDefaultAccountId } from '@/lib/db/accounts';
import { getComisionTarjetaPct } from '@/lib/db/config';
import type { FormaPagoProyecto, AprobacionCosto, MotivoCosto } from '@/lib/db/projects';

// ─── Crear proyecto desde cotización ─────────────────────────────────────────

export async function createProjectFromQuote(quoteId: string, formaPago: FormaPagoProyecto) {
  const db = getSupabaseAdmin();
  if (formaPago !== 'contado' && formaPago !== 'tarjeta') {
    return { error: 'Indica si el cliente pagará al contado o con tarjeta.' };
  }

  // Si ya existe un proyecto para esta cotización, redirigir al existente
  const { data: existing } = await db
    .from('projects')
    .select('id')
    .eq('quote_id', quoteId)
    .maybeSingle();

  if (existing) redirect(`/admin/projects/${existing.id}`);

  const { data: quote } = await db
    .from('quotes')
    .select('*, quote_items(*)')
    .eq('id', quoteId)
    .single();

  if (!quote) return { error: 'Cotización no encontrada' };

  // Resolver client_id: cotización directa o via lead convertido
  let clientId = quote.client_id as string | null;
  if (!clientId && quote.lead_id) {
    const { data: lead } = await db.from('leads').select('client_id').eq('id', quote.lead_id).single();
    clientId = lead?.client_id ?? null;
  }
  if (!clientId) return { error: 'Primero convierte el lead a cliente para crear un proyecto.' };

  // La instalación es obligatoria. Si la cotización no la tiene y el cliente
  // tiene una sola, se usa esa (y se deja registrada en la cotización).
  let installationId = (quote.installation_id as string | null) ?? null;
  if (!installationId) {
    const { data: inst } = await db.from('installations')
      .select('id').eq('client_id', clientId).eq('is_active', true).limit(2);
    if (inst?.length === 1) {
      installationId = inst[0].id as string;
      await db.from('quotes').update({ installation_id: installationId }).eq('id', quoteId);
    } else {
      return {
        error: inst?.length
          ? 'Selecciona la instalación en la cotización (Datos del cliente) y guarda antes de crear el proyecto.'
          : 'El cliente no tiene instalaciones: agrégala en la ficha del cliente y selecciónala en la cotización.',
      };
    }
  }

  // Crear proyecto
  const { data: project, error: projError } = await db
    .from('projects')
    .insert({
      quote_id:        quoteId,
      client_id:       clientId,
      installation_id: installationId,
      nombre:          `Proyecto ${quote.quote_number}`,
      estado:          'pendiente',
      forma_pago:      formaPago,
      // Se congela el % vigente: un cambio posterior en config no mueve lo acordado
      comision_tarjeta_pct: formaPago === 'tarjeta' ? await getComisionTarjetaPct() : null,
    })
    .select('id')
    .single();

  if (projError) return { error: projError.message };

  // Copiar ítems de la cotización al proyecto
  const items = (quote.quote_items ?? []) as Array<{
    id: string; description: string; quantity: number;
    unit_price_clp: number; costo_proveedor_clp: number;
    discount_percent: number; total_clp: number; sort_order: number;
  }>;

  if (items.length > 0) {
    await db.from('project_items').insert(
      items.map(i => ({
        project_id:          project.id,
        quote_item_id:       i.id,
        description:         i.description,
        quantity:            i.quantity,
        unit_price_clp:      i.unit_price_clp,
        costo_proveedor_clp: i.costo_proveedor_clp,
        discount_percent:    i.discount_percent,
        total_clp:           i.total_clp,
        sort_order:          i.sort_order,
      }))
    );
  }

  revalidatePath('/admin/projects');
  redirect(`/admin/projects/${project.id}`);
}

// ─── Actualizar proyecto ──────────────────────────────────────────────────────

export async function updateProject(id: string, formData: FormData) {
  const db = getSupabaseAdmin();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const payload: Record<string, any> = {
    nombre:        formData.get('nombre') as string,
    estado:        formData.get('estado') as string,
    fecha_inicio:  (formData.get('fecha_inicio') as string) || null,
    fecha_termino: (formData.get('fecha_termino') as string) || null,
    notas:         (formData.get('notas') as string) || null,
    updated_at:    new Date().toISOString(),
  };
  const formaPago = formData.get('forma_pago') as string | null;
  if (formaPago === 'contado' || formaPago === 'tarjeta') {
    const { data: actual } = await db.from('projects')
      .select('forma_pago, comision_tarjeta_pct').eq('id', id).single();
    payload.forma_pago = formaPago;
    if (formaPago === 'contado') payload.comision_tarjeta_pct = null;
    else if (actual?.forma_pago !== 'tarjeta' || actual?.comision_tarjeta_pct == null) {
      payload.comision_tarjeta_pct = await getComisionTarjetaPct();
    }
  }
  const { error } = await db.from('projects').update(payload).eq('id', id);

  if (error) return { error: error.message };
  revalidatePath(`/admin/projects/${id}`);
  return { ok: true };
}

// Asigna (o cambia) la instalación del proyecto. Si la cotización no tenía
// una, también queda registrada ahí.
export async function setProjectInstallation(projectId: string, installationId: string) {
  const db = getSupabaseAdmin();
  const { data: proj } = await db.from('projects').select('client_id, quote_id').eq('id', projectId).single();
  if (!proj) return { error: 'Proyecto no encontrado' };
  const { data: inst } = await db.from('installations').select('client_id').eq('id', installationId).single();
  if (!inst || inst.client_id !== proj.client_id) return { error: 'La instalación no es de este cliente' };
  const { error } = await db.from('projects')
    .update({ installation_id: installationId, updated_at: new Date().toISOString() }).eq('id', projectId);
  if (error) return { error: error.message };
  if (proj.quote_id) {
    await db.from('quotes').update({ installation_id: installationId })
      .eq('id', proj.quote_id).is('installation_id', null);
  }
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

// ─── Ítems del proyecto ───────────────────────────────────────────────────────

export async function upsertProjectItem(projectId: string, formData: FormData) {
  const db = getSupabaseAdmin();
  const itemId   = (formData.get('item_id') as string) || null;
  const qty      = parseFloat(formData.get('quantity') as string) || 1;
  const precio   = parseFloat(formData.get('unit_price_clp') as string) || 0;
  const costo    = parseFloat(formData.get('costo_proveedor_clp') as string) || 0;
  const descPct  = parseFloat(formData.get('discount_percent') as string) || 0;
  const total    = Math.round(precio * 1.19 * qty * (1 - descPct / 100));
  const order    = parseInt(formData.get('sort_order') as string) || 0;

  const payload = {
    project_id:          projectId,
    description:         formData.get('description') as string,
    quantity:            qty,
    unit_price_clp:      Math.round(precio),
    costo_proveedor_clp: Math.round(costo),
    discount_percent:    descPct,
    total_clp:           total,
    sort_order:          order,
  };

  let error;
  if (itemId) {
    ({ error } = await db.from('project_items').update(payload).eq('id', itemId));
  } else {
    ({ error } = await db.from('project_items').insert(payload));
  }

  if (error) return { error: error.message };
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

export async function deleteProjectItem(projectId: string, itemId: string) {
  const db = getSupabaseAdmin();
  await db.from('project_items').delete().eq('id', itemId);
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

// ─── Costos adicionales ───────────────────────────────────────────────────────

export async function addProjectCost(projectId: string, formData: FormData) {
  const db = getSupabaseAdmin();
  // Intentar primero con campo con_iva (después de migración)
  let insertData: any = {
    project_id:  projectId,
    descripcion: formData.get('descripcion') as string,
    monto_clp:   parseFloat(formData.get('monto_clp') as string) || 0,
    categoria:   formData.get('categoria') as string,
    notas:       (formData.get('notas') as string) || null,
  };

  // Agregar con_iva solo si se proporciona (después de migración)
  if (formData.has('con_iva')) {
    insertData.con_iva = formData.get('con_iva') === 'true';
  }

  // Aprobación del cliente: aprobado → se le cobra cobro_clp (c/IVA);
  // rechazado → lo asume Mercado Energy; pendiente → aún no se cobra.
  const aprobacion = (formData.get('aprobacion_cliente') as AprobacionCosto | null) ?? 'pendiente';
  if (!['pendiente', 'aprobado', 'rechazado'].includes(aprobacion)) return { error: 'Aprobación inválida' };
  insertData.aprobacion_cliente = aprobacion;
  const cobro = parseFloat(formData.get('cobro_clp') as string);
  insertData.cobro_clp = Number.isFinite(cobro) && cobro >= 0 ? Math.round(cobro) : null;
  const motivo = (formData.get('motivo') as MotivoCosto | null) || null;
  insertData.motivo = motivo && ['error_proyecto', 'mayor_costo', 'pedido_cliente', 'otro'].includes(motivo) ? motivo : null;

  const { error } = await db.from('project_costs').insert(insertData);

  if (error) return { error: error.message };
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

// ─── Importar costos de cotización como compras ──────────────────────────────

export async function importCostsAsPurchases(projectId: string) {
  const db = getSupabaseAdmin();

  // Obtener items del proyecto que tienen costo de proveedor
  const { data: items } = await db
    .from('project_items')
    .select('id, description, quantity, costo_proveedor_clp')
    .eq('project_id', projectId)
    .gt('costo_proveedor_clp', 0);

  if (!items?.length) {
    return { error: 'No hay items con costos de referencia para importar.' };
  }

  // Crear compras basadas en los costos de referencia
  const purchases = items.map(item => ({
    project_id: projectId,
    project_item_id: item.id,
    tipo: 'factura' as const,
    proveedor: 'Costo cotización',
    folio: null,
    cantidad_comprada: item.quantity,
    precio_unitario_sin_iva: item.costo_proveedor_clp,
    costo_referencia_sin_iva: null,
    monto_clp: item.quantity * item.costo_proveedor_clp,
    con_iva: false, // costos de cotización son netos
    fecha: new Date().toISOString().split('T')[0],
    notas: `Importado desde cotización: ${item.description}`,
  }));

  const { error } = await db.from('project_purchases').insert(purchases);

  if (error) return { error: error.message };

  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

// Cambia la aprobación del cliente de un costo adicional (y el monto a cobrar).
export async function updateProjectCostApproval(
  projectId: string,
  costId: string,
  aprobacion: AprobacionCosto,
  cobroClp: number | null,
) {
  if (!['pendiente', 'aprobado', 'rechazado'].includes(aprobacion)) return { error: 'Aprobación inválida' };
  if (cobroClp != null && (!Number.isFinite(cobroClp) || cobroClp < 0)) return { error: 'Monto a cobrar inválido' };
  const db = getSupabaseAdmin();
  const { error } = await db.from('project_costs')
    .update({ aprobacion_cliente: aprobacion, cobro_clp: cobroClp == null ? null : Math.round(cobroClp) })
    .eq('id', costId).eq('project_id', projectId);
  if (error) return { error: error.message };
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

export async function deleteProjectCost(projectId: string, costId: string) {
  const db = getSupabaseAdmin();
  await db.from('project_costs').delete().eq('id', costId);
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

// ─── Pagos ───────────────────────────────────────────────────────────────────

export async function addProjectPayment(projectId: string, formData: FormData) {
  const db = getSupabaseAdmin();
  const { error } = await db.from('project_payments').insert({
    project_id: projectId,
    monto_clp:  parseFloat(formData.get('monto_clp') as string) || 0,
    fecha:      formData.get('fecha') as string,
    metodo:     formData.get('metodo') as string,
    referencia: (formData.get('referencia') as string) || null,
    notas:      (formData.get('notas') as string) || null,
  });
  if (error) return { error: error.message };
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

// Edita un pago. Si tiene factura, recalcula la comisión (tarjeta: total
// factura − monto recibido) y actualiza el abono enlazado en Ventas.
export async function updateProjectPayment(projectId: string, paymentId: string, formData: FormData) {
  const monto = Math.round(parseFloat(String(formData.get('monto_clp') ?? '')) || 0);
  const fecha = String(formData.get('fecha') ?? '').trim();
  const metodo = String(formData.get('metodo') ?? '').trim() || 'transferencia';
  const referencia = String(formData.get('referencia') ?? '').trim() || null;
  const notas = String(formData.get('notas') ?? '').trim() || null;
  if (monto <= 0) return { error: 'Ingresa un monto válido' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { error: 'Ingresa la fecha' };

  const db = getSupabaseAdmin();
  const { data: link } = await db.from('sales_invoice_payments')
    .select('id, sales_invoices(total_clp)').eq('project_payment_id', paymentId).limit(1).maybeSingle();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const totalFactura = Number((link as any)?.sales_invoices?.total_clp) || 0;

  const esTarjeta = metodo === 'credito' || metodo === 'debito';
  let comision = 0;
  if (link && esTarjeta) {
    comision = totalFactura - monto;
    if (comision < 0) {
      return { error: `Lo recibido ($${monto.toLocaleString('es-CL')}) supera el total de la factura ($${totalFactura.toLocaleString('es-CL')}).` };
    }
  }

  const { error } = await db.from('project_payments')
    .update({ monto_clp: monto, fecha, metodo, referencia, notas, comision_clp: comision })
    .eq('id', paymentId).eq('project_id', projectId);
  if (error) return { error: error.message };

  if (link) {
    await db.from('sales_invoice_payments').update({
      fecha, metodo, referencia,
      notas: esTarjeta
        ? `Depositado $${monto.toLocaleString('es-CL')} · comisión Transbank $${comision.toLocaleString('es-CL')}`
        : null,
    }).eq('id', link.id);
  }

  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath('/admin/facturas');
  revalidatePath('/admin/finanzas');
  return { ok: true };
}

export async function deleteProjectPayment(projectId: string, paymentId: string) {
  const db = getSupabaseAdmin();
  // Un pago con factura no se borra directo: la factura es un documento
  // tributario (suma al IVA débito del F29) y quedaría sin su pago.
  const { data: link } = await db.from('sales_invoice_payments')
    .select('id').eq('project_payment_id', paymentId).limit(1).maybeSingle();
  if (link) return { error: 'Este pago tiene una factura adjunta. Quita primero la factura.' };

  const { error } = await db.from('project_payments').delete().eq('id', paymentId);
  if (error) return { error: error.message };
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

const METODOS_TARJETA = new Set(['credito', 'debito']);

function entero(v: FormDataEntryValue | null): number {
  const n = parseFloat(String(v ?? '').replace(/[^\d.-]/g, ''));
  return isNaN(n) ? 0 : Math.round(n);
}

function revalidarPagos(projectId: string) {
  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath('/admin/facturas');
  revalidatePath('/admin/facturas-venta');
  revalidatePath('/admin/finanzas');
}

// Adjunta la factura de venta que respalda un pago. Se ingresa el NETO; el IVA
// y el total se calculan. La factura queda en sales_invoices (Ventas / F29) y
// se enlaza al pago. En tarjeta: comisión = total factura − monto depositado.
export async function attachPaymentInvoice(projectId: string, paymentId: string, formData: FormData) {
  const folio = String(formData.get('folio') ?? '').trim();
  const neto = entero(formData.get('neto_clp'));
  const fechaEmision = String(formData.get('fecha_emision') ?? '').trim();
  if (!folio) return { error: 'Ingresa el N° de la factura' };
  if (neto <= 0) return { error: 'Ingresa el monto neto de la factura' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaEmision)) return { error: 'Ingresa la fecha de emisión' };

  const iva = Math.round(neto * 0.19);
  const total = neto + iva;

  const db = getSupabaseAdmin();
  const { data: pago } = await db.from('project_payments')
    .select('id, project_id, monto_clp, fecha, metodo, referencia')
    .eq('id', paymentId).single();
  if (!pago || pago.project_id !== projectId) return { error: 'No se encontró el pago' };

  const { data: yaTiene } = await db.from('sales_invoice_payments')
    .select('id').eq('project_payment_id', paymentId).limit(1).maybeSingle();
  if (yaTiene) return { error: 'Este pago ya tiene una factura adjunta' };

  // Anti-duplicado: mismo folio de factura emitida
  const { data: dup } = await db.from('sales_invoices')
    .select('id, client_nombre, fecha_emision')
    .eq('tipo', 'factura').eq('folio', folio).neq('estado', 'anulada')
    .limit(1).maybeSingle();
  if (dup) {
    return { error: `La factura N° ${folio} ya está registrada (${dup.client_nombre ?? 'sin cliente'}, ${dup.fecha_emision}).` };
  }

  const montoPago = Number(pago.monto_clp) || 0;
  const esTarjeta = METODOS_TARJETA.has(pago.metodo);
  const comision = esTarjeta ? total - montoPago : 0;
  if (esTarjeta && comision < 0) {
    return { error: `El total de la factura ($${total.toLocaleString('es-CL')}) es menor que lo depositado ($${montoPago.toLocaleString('es-CL')}). Revisa el neto.` };
  }

  // Cliente (snapshot) desde el proyecto
  const { data: proj } = await db.from('projects')
    .select('client_id, clients(nombre, rut)').eq('id', projectId).single();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cli = (proj as any)?.clients as { nombre: string | null; rut: string | null } | null;

  let image_path: string | null = null;
  const file = formData.get('file') as File | null;
  if (file && file.size > 0) {
    if (file.size > 4 * 1024 * 1024) return { error: 'El archivo supera 4 MB' };
    const ext = (file.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '') || 'pdf';
    try {
      image_path = await uploadSalesInvoiceDoc(await file.arrayBuffer(), ext, file.type || 'application/pdf');
    } catch (e) {
      return { error: 'No se pudo subir la factura: ' + (e instanceof Error ? e.message : '') };
    }
  }

  const user = await getAdminUser();
  const creadoPor = user?.name ?? user?.email ?? null;
  const { data: inv, error: invErr } = await db.from('sales_invoices').insert({
    project_id:       projectId,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    client_id:        (proj as any)?.client_id ?? null,
    client_nombre:    cli?.nombre ?? null,
    client_rut:       cli?.rut ?? null,
    tipo:             'factura',
    folio,
    fecha_emision:    fechaEmision,
    neto_clp:         neto,
    iva_clp:          iva,
    total_clp:        total,
    image_path,
    condicion_pago:   'contado',
    fecha_compromiso: fechaEmision,
    created_by:       creadoPor,
  }).select('id').single();
  if (invErr || !inv) {
    if (image_path) await deleteSalesInvoiceDoc(image_path);
    return { error: invErr?.message ?? 'No se pudo registrar la factura' };
  }

  // La factura queda pagada por su total: lo que no llegó a la cuenta es la
  // comisión de Transbank, no un saldo del cliente.
  const { error: linkErr } = await db.from('sales_invoice_payments').insert({
    sales_invoice_id:   inv.id,
    fecha:              pago.fecha,
    monto_clp:          total,
    metodo:             pago.metodo,
    referencia:         pago.referencia,
    notas:              esTarjeta
      ? `Depositado $${montoPago.toLocaleString('es-CL')} · comisión Transbank $${comision.toLocaleString('es-CL')}`
      : null,
    project_payment_id: paymentId,
    created_by:         creadoPor,
  });
  if (linkErr) {
    await db.from('sales_invoices').delete().eq('id', inv.id);
    if (image_path) await deleteSalesInvoiceDoc(image_path);
    return { error: linkErr.message };
  }

  const { error: comErr } = await db.from('project_payments')
    .update({ comision_clp: comision }).eq('id', paymentId);
  revalidarPagos(projectId);
  if (comErr) return { error: 'Factura registrada, pero no se pudo guardar la comisión: ' + comErr.message };
  return { ok: true };
}

// Quita la factura de un pago (para corregir un error de digitación): borra la
// factura de venta y su documento, y deja la comisión del pago en 0.
export async function removePaymentInvoice(projectId: string, paymentId: string): Promise<{ ok?: boolean; error?: string }> {
  const db = getSupabaseAdmin();
  const { data: links } = await db.from('sales_invoice_payments')
    .select('id, sales_invoice_id').eq('project_payment_id', paymentId);
  for (const l of links ?? []) {
    const { data: inv } = await db.from('sales_invoices').select('image_path').eq('id', l.sales_invoice_id).single();
    await db.from('sales_invoice_payments').delete().eq('id', l.id);
    // Solo se borra la factura si no le quedan otros pagos
    const { count } = await db.from('sales_invoice_payments')
      .select('id', { count: 'exact', head: true }).eq('sales_invoice_id', l.sales_invoice_id);
    if (!count) {
      await db.from('sales_invoices').delete().eq('id', l.sales_invoice_id);
      if (inv?.image_path) await deleteSalesInvoiceDoc(inv.image_path);
    }
  }
  await db.from('project_payments').update({ comision_clp: 0 }).eq('id', paymentId);
  revalidarPagos(projectId);
  return { ok: true };
}

// ─── Compras y anticipos ─────────────────────────────────────────────────────

export async function addProjectPurchase(projectId: string, formData: FormData) {
  const db = getSupabaseAdmin();
  const itemId = (formData.get('project_item_id') as string) || null;

  const cantidad = parseFloat(formData.get('cantidad_comprada') as string) || 1;
  const precioUnitario = parseFloat(formData.get('precio_unitario_sin_iva') as string) || 0;
  const costoReferencia = parseFloat(formData.get('costo_referencia_sin_iva') as string) || null;
  const montoTotal = cantidad * precioUnitario;

  const { data, error } = await db.from('project_purchases').insert({
    project_id:              projectId,
    project_item_id:         itemId || null,
    tipo:                    formData.get('tipo') as string,
    proveedor:               (formData.get('proveedor') as string) || null,
    folio:                   (formData.get('folio') as string) || null,
    cantidad_comprada:       cantidad,
    precio_unitario_sin_iva: precioUnitario,
    costo_referencia_sin_iva: costoReferencia,
    monto_clp:               montoTotal,
    con_iva:                 formData.get('con_iva') === 'true',
    fecha:                   formData.get('fecha') as string,
    notas:                   (formData.get('notas') as string) || null,
    settles_anticipo_id:     (formData.get('settles_anticipo_id') as string) || null,
    absorbs_anticipo:        formData.get('absorbs_anticipo') === 'true',
  }).select('id').single();
  if (error) return { error: error.message };

  // Comprobante de pago opcional, adjuntado al registrar la compra
  const file = formData.get('comprobante') as File | null;
  if (file && file.size > 0 && data) {
    const res = await subirComprobante(projectId, (data as { id: string }).id, file);
    if (res.error) return { error: 'Compra registrada, pero no se pudo subir el comprobante: ' + res.error };
  }
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

// Un comprobante puede estar compartido por varias líneas de una misma factura:
// el archivo se borra solo cuando ya ninguna compra lo usa.
async function borrarComprobanteSiHuerfano(path: string | null | undefined) {
  if (!path) return;
  const db = getSupabaseAdmin();
  const { count } = await db.from('project_purchases')
    .select('id', { count: 'exact', head: true }).eq('comprobante_path', path);
  if (!count) await db.storage.from('receipts').remove([path]);
}

// ─── Comprobante de pago al proveedor ────────────────────────────────────────
// Para pagos hechos por internet cuya factura llega después.

// Ids de las líneas de la misma compra agrupada (o solo la línea).
async function lineasDelGrupo(purchaseId: string, grupoId: string | null | undefined): Promise<string[]> {
  if (!grupoId) return [purchaseId];
  const { data } = await getSupabaseAdmin().from('project_purchases').select('id').eq('grupo_id', grupoId);
  const ids = (data ?? []).map(r => r.id as string);
  return ids.length ? ids : [purchaseId];
}

async function subirComprobante(projectId: string, purchaseId: string, file: File): Promise<{ error?: string }> {
  if (file.size > 4 * 1024 * 1024) return { error: 'El archivo supera 4 MB' };
  const db = getSupabaseAdmin();
  const { data: compra } = await db.from('project_purchases')
    .select('project_id, comprobante_path, grupo_id').eq('id', purchaseId).single();
  if (!compra || compra.project_id !== projectId) return { error: 'No se encontró la compra' };
  const ids = await lineasDelGrupo(purchaseId, compra.grupo_id);

  const ext = (file.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '') || 'pdf';
  const path = `comprobantes/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${ext}`;
  const { error: upErr } = await db.storage.from('receipts')
    .upload(path, await file.arrayBuffer(), { contentType: file.type || 'application/pdf', upsert: false });
  if (upErr) return { error: upErr.message };

  const { error } = await db.from('project_purchases').update({ comprobante_path: path }).in('id', ids);
  if (error) {
    await db.storage.from('receipts').remove([path]);
    return { error: error.message };
  }
  // Reemplazo: se borra el archivo anterior (si no lo usa otra línea)
  await borrarComprobanteSiHuerfano(compra.comprobante_path);
  return {};
}

export async function attachPurchaseComprobante(projectId: string, purchaseId: string, formData: FormData) {
  const file = formData.get('comprobante') as File | null;
  if (!file || file.size === 0) return { error: 'Elige el archivo del comprobante' };
  const res = await subirComprobante(projectId, purchaseId, file);
  if (res.error) return { error: res.error };
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

export async function removePurchaseComprobante(projectId: string, purchaseId: string) {
  const db = getSupabaseAdmin();
  const { data: compra } = await db.from('project_purchases')
    .select('project_id, comprobante_path, grupo_id').eq('id', purchaseId).single();
  if (!compra || compra.project_id !== projectId) return { error: 'No se encontró la compra' };
  const ids = await lineasDelGrupo(purchaseId, compra.grupo_id);
  const { error } = await db.from('project_purchases').update({ comprobante_path: null }).in('id', ids);
  if (error) return { error: error.message };
  await borrarComprobanteSiHuerfano(compra.comprobante_path);
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

export async function addProjectPurchaseBulk(projectId: string, lines: Array<{
  project_item_id: string | null;
  tipo: string;
  proveedor: string | null;
  folio: string | null;
  cantidad_comprada: number;
  precio_unitario_sin_iva: number;
  monto_clp: number;
  con_iva: boolean;
  fecha: string;
  notas: string | null;
}>) {
  if (!lines.length) return { ok: true };
  const db = getSupabaseAdmin();
  const { error } = await db.from('project_purchases').insert(
    lines.map(l => ({ ...l, project_id: projectId }))
  );
  if (error) return { error: error.message };
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

// Factura (o anticipo) con varios ítems del proyecto. Crea una compra por ítem
// con el mismo folio; si es factura, la registra UNA vez en Facturas → Compras
// (con su PDF) enlazada a la primera línea. El comprobante de pago se comparte.
export async function addMultiPurchaseInvoice(projectId: string, formData: FormData) {
  type Line = { project_item_id: string; cantidad_comprada: number; precio_unitario: number };
  let lines: Line[] = [];
  try { lines = JSON.parse(String(formData.get('lines') ?? '[]')); } catch { /* vacío */ }
  lines = lines.filter(l => l.project_item_id && l.cantidad_comprada > 0 && l.precio_unitario > 0);
  if (!lines.length) return { error: 'Selecciona al menos un ítem con cantidad y precio' };

  const tipo = formData.get('tipo') === 'anticipo' ? 'anticipo' : 'factura';
  const proveedor = String(formData.get('proveedor') ?? '').trim() || null;
  const rut = String(formData.get('rut') ?? '').trim() || null;
  const folio = String(formData.get('folio') ?? '').trim() || null;
  const fecha = String(formData.get('fecha') ?? '').trim();
  const conIva = formData.get('con_iva') === 'true';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { error: 'Ingresa la fecha' };
  const pdfIn = formData.get('factura_pdf') as File | null;
  if (tipo === 'factura' && pdfIn && pdfIn.size > 0 && !folio) {
    return { error: 'Para adjuntar el PDF de la factura ingresa su N° (folio)' };
  }

  const db = getSupabaseAdmin();

  // Anti-duplicado de la factura (por RUT, o por proveedor + folio)
  if (tipo === 'factura' && folio) {
    const dup = await findDuplicatePurchase(rut, folio, 'factura');
    if (dup) return { error: `Esa factura ya está registrada (${dup.proveedor ?? 'proveedor'} · folio ${dup.folio}, ${dup.fecha ?? 'sin fecha'}).` };
    if (!rut && proveedor) {
      const { data: mismo } = await db.from('expense_captures')
        .select('id, fecha').eq('folio', folio).ilike('proveedor', proveedor).neq('status', 'rechazado')
        .limit(1).maybeSingle();
      if (mismo) return { error: `Esa factura ya está registrada (${proveedor} · folio ${folio}, ${mismo.fecha ?? 'sin fecha'}).` };
    }
  }

  const subtotal = lines.reduce((s, l) => s + Math.round(l.cantidad_comprada * l.precio_unitario), 0);
  const neto = conIva ? Math.round(subtotal / 1.19) : subtotal;
  const total = conIva ? subtotal : neto + Math.round(neto * 0.19);
  const iva = total - neto;

  // Archivos: comprobante (compartido por las líneas) y PDF de la factura
  const subir = async (file: File, prefijo: string) => {
    const ext = (file.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '') || 'pdf';
    const path = `${prefijo}${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${ext}`;
    const { error } = await db.storage.from('receipts')
      .upload(path, await file.arrayBuffer(), { contentType: file.type || 'application/pdf', upsert: false });
    if (error) throw new Error(error.message);
    return path;
  };
  const subidos: string[] = [];
  const limpiar = async () => { if (subidos.length) await db.storage.from('receipts').remove(subidos); };

  let comprobante_path: string | null = null;
  let image_path: string | null = null;
  try {
    const comp = formData.get('comprobante') as File | null;
    if (comp && comp.size > 0) {
      if (comp.size > 4 * 1024 * 1024) return { error: 'El comprobante supera 4 MB' };
      comprobante_path = await subir(comp, 'comprobantes/'); subidos.push(comprobante_path);
    }
    const pdf = formData.get('factura_pdf') as File | null;
    if (tipo === 'factura' && pdf && pdf.size > 0) {
      if (pdf.size > 4 * 1024 * 1024) { await limpiar(); return { error: 'El PDF de la factura supera 4 MB' }; }
      image_path = await subir(pdf, ''); subidos.push(image_path);
    }
  } catch (e) {
    await limpiar();
    return { error: 'No se pudo subir el archivo: ' + (e instanceof Error ? e.message : '') };
  }

  const grupo_id = lines.length > 1 ? crypto.randomUUID() : null;
  const { data: compras, error } = await db.from('project_purchases').insert(lines.map(l => ({
    project_id:               projectId,
    project_item_id:          l.project_item_id,
    tipo,
    proveedor,
    folio,
    cantidad_comprada:        l.cantidad_comprada,
    precio_unitario_sin_iva:  l.precio_unitario,   // nombre histórico: con IVA si con_iva = true
    costo_referencia_sin_iva: null,
    monto_clp:                Math.round(l.cantidad_comprada * l.precio_unitario),
    con_iva:                  conIva,
    fecha,
    notas:                    null,
    comprobante_path,
    grupo_id,
  }))).select('id');
  if (error || !compras?.length) {
    await limpiar();
    return { error: 'No se pudieron registrar las compras: ' + (error?.message ?? '') };
  }

  if (tipo === 'factura' && folio) {
    const user = await getAdminUser();
    const quien = user?.name ?? user?.email ?? null;
    const { error: capErr } = await db.from('expense_captures').insert({
      image_path,
      status:       'aprobado',
      origen:       image_path ? 'foto' : 'manual',
      project_id:   projectId,
      sin_proyecto: false,
      purchase_id:  (compras[0] as { id: string }).id,
      proveedor, rut,
      tipo:         'factura',
      folio, fecha, neto, iva, total,
      con_iva:      true,
      account_id:   await getDefaultAccountId(),
      notas:        `${lines.length} ítem(s) del proyecto`,
      captured_by:  quien,
      reviewed_by:  quien,
      reviewed_at:  new Date().toISOString(),
    });
    if (capErr) {
      await db.from('project_purchases').delete().in('id', compras.map(c => (c as { id: string }).id));
      await limpiar();
      return { error: 'No se pudo registrar la factura: ' + capErr.message };
    }
  }

  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath('/admin/facturas');
  return { ok: true };
}

export async function updateProjectPurchase(projectId: string, purchaseId: string, formData: FormData) {
  const db = getSupabaseAdmin();

  const cantidad = parseFloat(formData.get('cantidad_comprada') as string) || 1;
  const precioUnitario = parseFloat(formData.get('precio_unitario_sin_iva') as string) || 0;
  const costoReferencia = parseFloat(formData.get('costo_referencia_sin_iva') as string) || null;
  const montoTotal = cantidad * precioUnitario;

  const { error } = await db.from('project_purchases')
    .update({
      tipo:                    formData.get('tipo') as string,
      proveedor:               (formData.get('proveedor') as string) || null,
      folio:                   (formData.get('folio') as string) || null,
      cantidad_comprada:       cantidad,
      precio_unitario_sin_iva: precioUnitario,
      costo_referencia_sin_iva: costoReferencia,
      monto_clp:               montoTotal,
      con_iva:                 formData.get('con_iva') === 'true',
      fecha:                   formData.get('fecha') as string,
      notas:                   (formData.get('notas') as string) || null,
      settles_anticipo_id:     (formData.get('settles_anticipo_id') as string) || null,
      absorbs_anticipo:        formData.get('absorbs_anticipo') === 'true',
    })
    .eq('id', purchaseId)
    .eq('project_id', projectId);

  if (error) return { error: error.message };
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

export async function deleteProjectPurchase(projectId: string, purchaseId: string) {
  const db = getSupabaseAdmin();
  // Si la compra viene de una factura registrada (expense_captures), la
  // factura se borra con ella: si no, quedaría huérfana en Facturas → Compras.
  const { data: compra } = await db.from('project_purchases')
    .select('comprobante_path, tipo, folio, proveedor, fecha').eq('id', purchaseId).maybeSingle();
  const { data: caps } = await db.from('expense_captures')
    .select('id, image_path, xml_path').eq('purchase_id', purchaseId);
  for (const c of caps ?? []) {
    // Factura con varios ítems: si quedan otras líneas, la factura pasa a una de ellas
    let hermana: { id: string } | null = null;
    if (compra?.folio) {
      let q = db.from('project_purchases').select('id')
        .eq('project_id', projectId).eq('tipo', compra.tipo).eq('folio', compra.folio)
        .eq('fecha', compra.fecha).neq('id', purchaseId).limit(1);
      q = compra.proveedor ? q.eq('proveedor', compra.proveedor) : q.is('proveedor', null);
      hermana = (await q.maybeSingle()).data as { id: string } | null;
    }
    if (hermana) {
      await db.from('expense_captures').update({ purchase_id: hermana.id }).eq('id', c.id);
      continue;
    }
    const paths = [c.image_path, c.xml_path].filter((p): p is string => !!p);
    if (paths.length) await db.storage.from('receipts').remove(paths);
    await db.from('expense_captures').delete().eq('id', c.id);
  }
  await db.from('project_purchases').delete().eq('id', purchaseId);
  await borrarComprobanteSiHuerfano(compra?.comprobante_path);
  revalidatePath(`/admin/projects/${projectId}`);
  if (caps?.length) revalidatePath('/admin/facturas');
  return { ok: true };
}

// Factura de compra que respalda un anticipo. Se ingresa el NETO; IVA y total
// se calculan. Crea la factura en Facturas → Compras (con su PDF) y la compra
// tipo 'factura' en el proyecto, que salda el anticipo y lo incluye (así el
// anticipo no se cuenta dos veces en caja ni en el avance de pago).
export async function attachInvoiceToAnticipo(projectId: string, anticipoId: string, formData: FormData) {
  const folio = String(formData.get('folio') ?? '').trim();
  const proveedor = String(formData.get('proveedor') ?? '').trim() || null;
  const rut = String(formData.get('rut') ?? '').trim() || null;
  const fecha = String(formData.get('fecha') ?? '').trim();
  const notas = String(formData.get('notas') ?? '').trim() || null;
  const neto = entero(formData.get('neto'));
  if (!folio) return { error: 'Ingresa el N° de la factura' };
  if (neto <= 0) return { error: 'Ingresa el monto neto' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { error: 'Ingresa la fecha de la factura' };

  const iva = Math.round(neto * 0.19);
  const total = neto + iva;

  const db = getSupabaseAdmin();
  const { data: anticipo } = await db.from('project_purchases')
    .select('id, project_id, project_item_id, tipo').eq('id', anticipoId).single();
  if (!anticipo || anticipo.project_id !== projectId || anticipo.tipo !== 'anticipo') {
    return { error: 'No se encontró el anticipo' };
  }
  const { data: yaSaldado } = await db.from('project_purchases')
    .select('id').eq('settles_anticipo_id', anticipoId).limit(1).maybeSingle();
  if (yaSaldado) return { error: 'Este anticipo ya tiene una factura' };

  // Anti-duplicado: por RUT (regla general) o, sin RUT, por proveedor + folio
  const dup = await findDuplicatePurchase(rut, folio, 'factura');
  if (dup) return { error: `Esa factura ya está registrada (${dup.proveedor ?? 'proveedor'} · folio ${dup.folio}, ${dup.fecha ?? 'sin fecha'}).` };
  if (!rut && proveedor) {
    const { data: mismo } = await db.from('expense_captures')
      .select('id, fecha').eq('folio', folio).ilike('proveedor', proveedor).neq('status', 'rechazado')
      .limit(1).maybeSingle();
    if (mismo) return { error: `Esa factura ya está registrada (${proveedor} · folio ${folio}, ${mismo.fecha ?? 'sin fecha'}).` };
  }

  let image_path: string | null = null;
  const file = formData.get('file') as File | null;
  if (file && file.size > 0) {
    if (file.size > 4 * 1024 * 1024) return { error: 'El archivo supera 4 MB' };
    const ext = (file.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '') || 'pdf';
    try {
      image_path = await uploadReceiptImage(await file.arrayBuffer(), ext, file.type || 'application/pdf');
    } catch (e) {
      return { error: 'No se pudo subir la factura: ' + (e instanceof Error ? e.message : '') };
    }
  }

  const { data: compra, error: compraErr } = await db.from('project_purchases').insert({
    project_id:               projectId,
    project_item_id:          anticipo.project_item_id,
    tipo:                     'factura',
    proveedor,
    folio,
    cantidad_comprada:        1,
    precio_unitario_sin_iva:  total,
    costo_referencia_sin_iva: null,
    monto_clp:                total,
    con_iva:                  true,
    fecha,
    notas,
    settles_anticipo_id:      anticipoId,
    absorbs_anticipo:         true,
  }).select('id').single();
  if (compraErr || !compra) {
    if (image_path) await db.storage.from('receipts').remove([image_path]);
    return { error: 'No se pudo registrar la factura en el proyecto: ' + (compraErr?.message ?? '') };
  }

  const user = await getAdminUser();
  const quien = user?.name ?? user?.email ?? null;
  const { error: capErr } = await db.from('expense_captures').insert({
    image_path,
    status:          'aprobado',
    origen:          image_path ? 'foto' : 'manual',
    project_id:      projectId,
    project_item_id: anticipo.project_item_id,
    sin_proyecto:    false,
    purchase_id:     compra.id,
    proveedor, rut,
    tipo:            'factura',
    folio, fecha, neto, iva, total,
    con_iva:         true,
    account_id:      await getDefaultAccountId(),
    notas,
    captured_by:     quien,
    reviewed_by:     quien,
    reviewed_at:     new Date().toISOString(),
  });
  if (capErr) {
    await db.from('project_purchases').delete().eq('id', compra.id);
    if (image_path) await db.storage.from('receipts').remove([image_path]);
    return { error: 'No se pudo registrar la factura: ' + capErr.message };
  }

  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath('/admin/facturas');
  revalidatePath('/admin/finanzas');
  return { ok: true };
}

// ─── Factura para compras ya registradas (una o varias líneas) ──────────────
// Compras pagadas antes de recibir la factura (p. ej. por internet): cuando
// llega, se adjunta UNA vez para todas las líneas que cubre. Quedan agrupadas
// (grupo_id), con el folio, y la factura entra a Facturas → Compras.

export async function attachInvoiceToPurchases(projectId: string, formData: FormData) {
  let ids: string[] = [];
  try { ids = JSON.parse(String(formData.get('ids') ?? '[]')); } catch { /* vacío */ }
  ids = [...new Set(ids.filter(x => typeof x === 'string' && x))];
  const folio = String(formData.get('folio') ?? '').trim();
  const proveedor = String(formData.get('proveedor') ?? '').trim() || null;
  const rut = String(formData.get('rut') ?? '').trim() || null;
  const fecha = String(formData.get('fecha') ?? '').trim();
  const notas = String(formData.get('notas') ?? '').trim() || null;
  const neto = entero(formData.get('neto'));
  if (!ids.length) return { error: 'Selecciona las compras que cubre la factura' };
  if (!folio) return { error: 'Ingresa el N° de la factura' };
  if (neto <= 0) return { error: 'Ingresa el monto neto' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { error: 'Ingresa la fecha de la factura' };
  const iva = Math.round(neto * 0.19);
  const total = neto + iva;

  const db = getSupabaseAdmin();
  const { data: lineas } = await db.from('project_purchases')
    .select('id, project_id, project_item_id, tipo, folio, grupo_id').in('id', ids);
  if (!lineas || lineas.length !== ids.length || lineas.some(l => l.project_id !== projectId)) {
    return { error: 'No se encontraron las compras' };
  }
  if (lineas.some(l => l.tipo !== 'factura')) return { error: 'Solo compras de tipo factura (los anticipos tienen su propio botón)' };
  if (lineas.some(l => l.folio)) return { error: 'Alguna de las compras ya tiene factura' };

  const dup = await findDuplicatePurchase(rut, folio, 'factura');
  if (dup) return { error: `Esa factura ya está registrada (${dup.proveedor ?? 'proveedor'} · folio ${dup.folio}, ${dup.fecha ?? 'sin fecha'}).` };
  if (!rut && proveedor) {
    const { data: mismo } = await db.from('expense_captures')
      .select('id, fecha').eq('folio', folio).ilike('proveedor', proveedor).neq('status', 'rechazado')
      .limit(1).maybeSingle();
    if (mismo) return { error: `Esa factura ya está registrada (${proveedor} · folio ${folio}, ${mismo.fecha ?? 'sin fecha'}).` };
  }

  let image_path: string | null = null;
  const file = formData.get('file') as File | null;
  if (file && file.size > 0) {
    if (file.size > 4 * 1024 * 1024) return { error: 'El archivo supera 4 MB' };
    const ext = (file.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '') || 'pdf';
    try {
      image_path = await uploadReceiptImage(await file.arrayBuffer(), ext, file.type || 'application/pdf');
    } catch (e) {
      return { error: 'No se pudo subir la factura: ' + (e instanceof Error ? e.message : '') };
    }
  }

  // Mismo grupo para todas (se reutiliza el existente si lo hay)
  const grupo_id = ids.length > 1
    ? (lineas.find(l => l.grupo_id)?.grupo_id ?? crypto.randomUUID())
    : (lineas[0].grupo_id ?? null);
  const cambios: Record<string, unknown> = { folio, grupo_id };
  if (proveedor) cambios.proveedor = proveedor;
  const { error: updErr } = await db.from('project_purchases').update(cambios).in('id', ids);
  if (updErr) {
    if (image_path) await db.storage.from('receipts').remove([image_path]);
    return { error: 'No se pudieron actualizar las compras: ' + updErr.message };
  }

  const user = await getAdminUser();
  const quien = user?.name ?? user?.email ?? null;
  const { error: capErr } = await db.from('expense_captures').insert({
    image_path,
    status:          'aprobado',
    origen:          image_path ? 'foto' : 'manual',
    project_id:      projectId,
    project_item_id: ids.length === 1 ? lineas[0].project_item_id : null,
    sin_proyecto:    false,
    purchase_id:     ids[0],
    proveedor, rut,
    tipo:            'factura',
    folio, fecha, neto, iva, total,
    con_iva:         true,
    account_id:      await getDefaultAccountId(),
    notas:           notas ?? (ids.length > 1 ? `${ids.length} ítem(s) del proyecto` : null),
    captured_by:     quien,
    reviewed_by:     quien,
    reviewed_at:     new Date().toISOString(),
  });
  if (capErr) {
    await db.from('project_purchases').update({ folio: null }).in('id', ids);
    if (image_path) await db.storage.from('receipts').remove([image_path]);
    return { error: 'No se pudo registrar la factura: ' + capErr.message };
  }

  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath('/admin/facturas');
  revalidatePath('/admin/finanzas');
  return { ok: true };
}

// ─── Reimportar ítems desde cotización ───────────────────────────────────────

export async function reimportItemsFromQuote(projectId: string) {
  const db = getSupabaseAdmin();

  const { data: project } = await db
    .from('projects')
    .select('quote_id')
    .eq('id', projectId)
    .single();

  if (!project?.quote_id) return { error: 'Este proyecto no tiene cotización vinculada.' };

  const { data: quoteItems } = await db
    .from('quote_items')
    .select('id, description, quantity, unit_price_clp, costo_proveedor_clp, discount_percent, total_clp, sort_order')
    .eq('quote_id', project.quote_id)
    .order('sort_order');

  if (!quoteItems?.length) return { error: 'La cotización no tiene ítems.' };

  // Borrar ítems actuales y reemplazar
  await db.from('project_items').delete().eq('project_id', projectId);

  const { error } = await db.from('project_items').insert(
    quoteItems.map(i => ({
      project_id:          projectId,
      quote_item_id:       i.id,
      description:         i.description,
      quantity:            i.quantity,
      unit_price_clp:      i.unit_price_clp,
      costo_proveedor_clp: i.costo_proveedor_clp,
      discount_percent:    i.discount_percent,
      total_clp:           i.total_clp,
      sort_order:          i.sort_order,
    }))
  );

  if (error) return { error: error.message };
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

// ─── Eliminar proyecto ──────────────────────────────────────────────────────

export async function deleteProject(projectId: string) {
  const db = getSupabaseAdmin();

  // Eliminar todas las entidades relacionadas en orden
  await db.from('project_payments').delete().eq('project_id', projectId);
  await db.from('project_purchases').delete().eq('project_id', projectId);
  await db.from('project_costs').delete().eq('project_id', projectId);
  await db.from('project_items').delete().eq('project_id', projectId);

  // Finalmente eliminar el proyecto
  const { error } = await db.from('projects').delete().eq('id', projectId);

  if (error) return { error: error.message };

  revalidatePath('/admin/projects');
  redirect('/admin/projects');
}

export async function deleteMultipleProjects(projectIds: string[]) {
  const db = getSupabaseAdmin();

  // Eliminar todas las entidades relacionadas en lotes
  for (const projectId of projectIds) {
    await db.from('project_payments').delete().eq('project_id', projectId);
    await db.from('project_purchases').delete().eq('project_id', projectId);
    await db.from('project_costs').delete().eq('project_id', projectId);
    await db.from('project_items').delete().eq('project_id', projectId);
  }

  // Eliminar todos los proyectos de una vez
  const { error } = await db.from('projects').delete().in('id', projectIds);

  if (error) return { error: error.message };

  revalidatePath('/admin/projects');
  return { ok: true, deleted: projectIds.length };
}
