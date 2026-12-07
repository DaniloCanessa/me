import { getSupabaseAdmin } from '@/lib/supabase';

export type ProjectRow = {
  id: string;
  quote_id: string | null;
  client_id: string;
  installation_id: string | null;
  nombre: string;
  estado: 'pendiente' | 'en_ejecucion' | 'completado' | 'cancelado';
  fecha_inicio: string | null;
  fecha_termino: string | null;
  assigned_to: string | null;
  notas: string | null;
  created_at: string;
  updated_at: string;
  forma_pago?: FormaPagoProyecto | null;      // null = proyecto antiguo (se trata como contado)
  comision_tarjeta_pct?: number | null;       // % neto vigente al elegir tarjeta
  // joined
  client_name: string;
  quote_number: string | null;
};

export type ProjectItem = {
  id: string;
  project_id: string;
  quote_item_id: string | null;
  description: string;
  quantity: number;
  unit_price_clp: number;
  costo_proveedor_clp: number;
  discount_percent: number;
  total_clp: number;
  sort_order: number;
};

export type FormaPagoProyecto = 'contado' | 'tarjeta';

export type AprobacionCosto = 'pendiente' | 'aprobado' | 'rechazado';
export type MotivoCosto = 'error_proyecto' | 'mayor_costo' | 'pedido_cliente' | 'otro';

export type ProjectCost = {
  id: string;
  project_id: string;
  descripcion: string;
  monto_clp: number;
  con_iva: boolean;
  categoria: string;
  notas: string | null;
  created_at: string;
  // Sin la migración proyecto_forma_pago_costos_aprobacion.sql estos vienen undefined
  aprobacion_cliente?: AprobacionCosto;
  cobro_clp?: number | null;       // c/IVA, lo que se cobra al cliente si está aprobado
  motivo?: MotivoCosto | null;
};

export async function getProjects(): Promise<ProjectRow[]> {
  const db = getSupabaseAdmin();
  const { data } = await db
    .from('projects')
    .select(`
      *,
      clients!inner(nombre),
      quotes(quote_number)
    `)
    .order('created_at', { ascending: false });

  return (data ?? []).map((p: Record<string, unknown>) => ({
    ...(p as Omit<ProjectRow, 'client_name' | 'quote_number'>),
    client_name:  (p.clients as { nombre: string })?.nombre ?? '—',
    quote_number: (p.quotes  as { quote_number: string } | null)?.quote_number ?? null,
  }));
}

export async function getProject(id: string): Promise<ProjectRow | null> {
  const db = getSupabaseAdmin();
  const { data } = await db
    .from('projects')
    .select(`
      *,
      clients!inner(nombre),
      quotes(quote_number)
    `)
    .eq('id', id)
    .single();

  if (!data) return null;
  const p = data as Record<string, unknown>;
  return {
    ...(p as Omit<ProjectRow, 'client_name' | 'quote_number'>),
    client_name:  (p.clients as { nombre: string })?.nombre ?? '—',
    quote_number: (p.quotes  as { quote_number: string } | null)?.quote_number ?? null,
  };
}

export async function getProjectItems(projectId: string): Promise<ProjectItem[]> {
  const db = getSupabaseAdmin();
  const { data } = await db
    .from('project_items')
    .select('*')
    .eq('project_id', projectId)
    .order('sort_order');
  return (data ?? []) as ProjectItem[];
}

export async function getProjectCosts(projectId: string): Promise<ProjectCost[]> {
  const db = getSupabaseAdmin();
  const { data } = await db
    .from('project_costs')
    .select('*')
    .eq('project_id', projectId)
    .order('created_at');
  return (data ?? []) as ProjectCost[];
}

// Factura de venta que respalda un pago (sales_invoices, enlazada por
// sales_invoice_payments.project_payment_id).
export type ProjectPaymentInvoice = {
  id: string;
  folio: string | null;
  fecha_emision: string;
  neto_clp: number;
  iva_clp: number;
  total_clp: number;
  image_path: string | null;
  estado: string;
  doc_url?: string | null;   // URL firmada del PDF (la arma la página)
};

export type ProjectPayment = {
  id: string;
  project_id: string;
  monto_clp: number;          // lo recibido en la cuenta (tarjeta: lo depositado por Transbank)
  fecha: string;
  metodo: string;
  referencia: string | null;
  notas: string | null;
  created_at: string;
  comision_clp?: number;      // c/IVA = total factura − monto depositado (solo tarjeta)
  factura?: ProjectPaymentInvoice | null;
};

export async function getProjectPayments(projectId: string): Promise<ProjectPayment[]> {
  const db = getSupabaseAdmin();
  const { data } = await db
    .from('project_payments')
    .select('*, sales_invoice_payments(sales_invoices(id, folio, fecha_emision, neto_clp, iva_clp, total_clp, image_path, estado))')
    .eq('project_id', projectId)
    .order('fecha', { ascending: false });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ((data ?? []) as any[]).map(({ sales_invoice_payments: links, ...p }) => ({
    ...p,
    monto_clp:    Number(p.monto_clp) || 0,
    comision_clp: Number(p.comision_clp) || 0,
    factura:      links?.[0]?.sales_invoices ?? null,
  })) as ProjectPayment[];
}

export type ProjectPurchase = {
  id: string;
  project_id: string;
  project_item_id: string | null;
  tipo: 'factura' | 'anticipo';
  proveedor: string | null;
  folio: string | null;
  cantidad_comprada: number;
  precio_unitario_sin_iva: number;
  costo_referencia_sin_iva: number | null;
  monto_clp: number;
  con_iva: boolean; // true = monto_clp ya incluye IVA; false = neto (se aplica ×1.19)
  fecha: string;
  notas: string | null;
  created_at: string;
  // Ciclo anticipo→factura (Fase C). En una factura: anticipo que salda + si su
  // monto ya lo incluye (absorbs). En un anticipo: ambos null/false.
  settles_anticipo_id: string | null;
  absorbs_anticipo: boolean;
  comprobante_path?: string | null; // comprobante de pago al proveedor (bucket receipts)
  grupo_id?: string | null;         // líneas de una misma compra/factura (varios ítems)
};

export async function getProjectPurchases(projectId: string): Promise<ProjectPurchase[]> {
  const db = getSupabaseAdmin();
  const { data } = await db
    .from('project_purchases')
    .select('*')
    .eq('project_id', projectId)
    .order('fecha', { ascending: false });
  return (data ?? []) as ProjectPurchase[];
}

export async function getProjectsByClient(clientId: string): Promise<ProjectRow[]> {
  const db = getSupabaseAdmin();
  const { data } = await db
    .from('projects')
    .select(`
      *,
      clients!inner(nombre),
      quotes(quote_number)
    `)
    .eq('client_id', clientId)
    .order('created_at', { ascending: false });

  return (data ?? []).map((p: Record<string, unknown>) => ({
    ...(p as Omit<ProjectRow, 'client_name' | 'quote_number'>),
    client_name:  (p.clients as { nombre: string })?.nombre ?? '—',
    quote_number: (p.quotes  as { quote_number: string } | null)?.quote_number ?? null,
  }));
}

// ─── Etapas (Carta Gantt) ────────────────────────────────────────────────────
// Las fechas no se guardan: se calculan con lib/gantt.ts (scheduleStages).

export type ProjectStage = {
  id: string;
  project_id: string;
  nombre: string;
  responsable: string | null;
  duracion_dias: number;
  paralela: boolean;
  avance_pct: number;
  notas: string | null;
  inicio_manual: string | null; // YYYY-MM-DD; null = automático (encadenada)
  fin_real?: string | null;     // YYYY-MM-DD; término real (al 100%). Sin migración: undefined
  peso_pct?: number | null;     // % del proyecto en el avance; todos null = se pondera por días
  sort_order: number;
};

export async function getProjectStages(projectId: string): Promise<ProjectStage[]> {
  const db = getSupabaseAdmin();
  const { data } = await db
    .from('project_stages')
    .select('*')
    .eq('project_id', projectId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  return (data ?? []) as ProjectStage[];
}
