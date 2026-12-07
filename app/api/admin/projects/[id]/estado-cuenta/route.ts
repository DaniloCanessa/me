import { renderToBuffer } from '@react-pdf/renderer';
import type { DocumentProps } from '@react-pdf/renderer';
import { createElement } from 'react';
import type { ReactElement } from 'react';
import { isAdminAuthenticated } from '@/lib/auth';
import { getProject, getProjectItems, getProjectCosts, getProjectPayments } from '@/lib/db/projects';
import { getComisionTarjetaPct } from '@/lib/db/config';
import { getSupabaseAdmin } from '@/lib/supabase';
import { direccionInstalacion, logoPng } from '@/lib/gantt-report';
import { hoyChileISO } from '@/lib/gantt';
import { resumenCobro, pagadoPorCliente, cobroCosto } from '@/lib/project-money';
import { EstadoCuentaPDF, type EstadoCuentaLinea } from '@/lib/pdf/EstadoCuentaPDF';

const MEDIOS: Record<string, string> = {
  transferencia: 'Transferencia',
  cheque:        'Cheque',
  efectivo:      'Efectivo',
  credito:       'Tarjeta de crédito',
  debito:        'Tarjeta de débito',
  otro:          'Otro',
};

// PDF "Estado de cuenta" del proyecto para el cliente: valor del proyecto,
// pagos recibidos y saldo a pagar (mismo cálculo que la ficha del proyecto).
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthenticated())) {
    return Response.json({ error: 'No autorizado' }, { status: 401 });
  }
  const { id } = await params;
  const [project, items, costs, payments, pctVigente] = await Promise.all([
    getProject(id), getProjectItems(id), getProjectCosts(id), getProjectPayments(id), getComisionTarjetaPct(),
  ]);
  if (!project) return Response.json({ error: 'Proyecto no encontrado' }, { status: 404 });

  const db = getSupabaseAdmin();
  const [{ data: cli }, direccion] = await Promise.all([
    db.from('clients').select('nombre, rut, email, telefono, atencion_a').eq('id', project.client_id).single(),
    direccionInstalacion(project.installation_id, project.client_id),
  ]);

  const pctTarjeta = project.comision_tarjeta_pct ?? pctVigente;
  const r = resumenCobro({ items, costs, payments, formaPago: project.forma_pago, pctTarjeta });

  const lineas: EstadoCuentaLinea[] = [
    {
      concepto: project.quote_number ? `Cotización ${project.quote_number}` : 'Valor contratado',
      detalle: `Neto ${clp(r.cotizacion.neto)} + IVA ${clp(r.cotizacion.iva)}`,
      monto: r.cotizacion.total,
    },
    ...costs.filter(c => cobroCosto(c) > 0).map(c => ({
      concepto: `Adicional: ${c.descripcion}`,
      detalle: netoMasIva(cobroCosto(c)),
      monto: cobroCosto(c),
    })),
  ];
  if (r.recargo > 0) {
    lineas.push({
      concepto: 'Recargo pago con tarjeta',
      monto: r.recargo,
    });
  }

  const pagos = [...payments]
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .map(p => ({
      fecha: p.fecha,
      medio: MEDIOS[p.metodo] ?? p.metodo,
      documento: p.factura && p.factura.estado !== 'anulada' && p.factura.folio ? `Factura N° ${p.factura.folio}` : null,
      monto: pagadoPorCliente(p, pctTarjeta),
    }));

  const el = createElement(EstadoCuentaPDF, {
    logoSrc: `data:image/png;base64,${logoPng().toString('base64')}`,
    fechaEmision: hoyChileISO(),
    proyecto: project.nombre,
    cotizacion: project.quote_number,
    cliente: {
      nombre:   cli?.nombre ?? project.client_name,
      rut:      cli?.rut ?? null,
      atencion: cli?.atencion_a ?? null,
      email:    cli?.email ?? null,
      telefono: cli?.telefono ?? null,
    },
    direccion,
    formaPago: project.forma_pago ?? null,
    pctTarjeta,
    lineas,
    total: r.total,
    pagos,
    totalPagado: r.totalPagado,
    saldo: r.saldo,
  }) as unknown as ReactElement<DocumentProps>;
  const buffer = await renderToBuffer(el);

  const archivo = `Estado de cuenta ${project.nombre}`.normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\w\s.-]/g, '').trim().replace(/\s+/g, '_');
  return new Response(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${archivo}.pdf"`,
    },
  });
}

// Desglose de un monto con IVA incluido: neto + IVA (suman exactamente el monto).
function netoMasIva(conIva: number) {
  const neto = Math.round(conIva / 1.19);
  return `Neto ${clp(neto)} + IVA ${clp(conIva - neto)}`;
}

function clp(n: number) {
  return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(n);
}
