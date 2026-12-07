import { notFound } from 'next/navigation';
import { getProject, getProjectItems, getProjectCosts, getProjectPayments, getProjectPurchases, getProjectStages } from '@/lib/db/projects';
import { iniciales } from '@/lib/gantt';
import type { InstallationInfo } from './InstallationCard';
import { getSupabaseAdmin } from '@/lib/supabase';
import { getReceiptSignedUrl } from '@/lib/db/expenses';
import ProjectDetail from './ProjectDetail';
import LinkInvoicesPanel from '@/components/admin/LinkInvoicesPanel';
import { getSalesInvoiceDocSignedUrl } from '@/lib/db/sales';
import { getComisionTarjetaPct } from '@/lib/db/config';

export default async function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getSupabaseAdmin();

  const [project, items, costs, payments, purchases, comisionTarjetaPct, stages] = await Promise.all([
    getProject(id),
    getProjectItems(id),
    getProjectCosts(id),
    getProjectPayments(id),
    getProjectPurchases(id),
    getComisionTarjetaPct(),
    getProjectStages(id),
  ]);

  if (!project) notFound();

  // PDF de la factura de venta de cada pago (bucket privado → URL firmada)
  await Promise.all(payments.map(async (p) => {
    if (p.factura?.image_path) p.factura.doc_url = await getSalesInvoiceDocSignedUrl(p.factura.image_path);
  }));

  // Ítems originales de la cotización (para tab "Cotización original")
  let quoteItems: Array<{ id: string; description: string; quantity: number; unit_price_clp: number; costo_proveedor_clp: number; total_clp: number; discount_percent: number }> = [];
  if (project.quote_id) {
    const { data } = await db
      .from('quote_items')
      .select('id, description, quantity, unit_price_clp, costo_proveedor_clp, total_clp, discount_percent, sort_order')
      .eq('quote_id', project.quote_id)
      .order('sort_order');
    quoteItems = data ?? [];
  }

  // Boletas (imágenes) de gastos aprobados con este proyecto, indexadas por compra.
  const receiptUrls: Record<string, string> = {};
  if (purchases.length) {
    const { data: receipts } = await db
      .from('expense_captures')
      .select('purchase_id, image_path')
      .eq('project_id', id)
      .not('purchase_id', 'is', null);
    await Promise.all((receipts ?? []).map(async (r) => {
      const pid = r.purchase_id as string | null;
      const path = r.image_path as string | null;
      if (!pid || !path) return;
      const url = await getReceiptSignedUrl(path);
      if (url) receiptUrls[pid] = url;
    }));
  }

  // Factura con varios ítems: el PDF está enlazado a una línea; se muestra en
  // todas las líneas de la misma factura (tipo + proveedor + folio + fecha).
  const claveFactura = (p: { tipo: string; proveedor: string | null; folio: string | null; fecha: string }) =>
    p.folio ? `${p.tipo}|${p.proveedor ?? ''}|${p.folio}|${p.fecha}` : null;
  const urlPorFactura = new Map<string, string>();
  for (const p of purchases) {
    const k = claveFactura(p);
    if (k && receiptUrls[p.id]) urlPorFactura.set(k, receiptUrls[p.id]);
  }
  for (const p of purchases) {
    const k = claveFactura(p);
    if (k && !receiptUrls[p.id] && urlPorFactura.has(k)) receiptUrls[p.id] = urlPorFactura.get(k)!;
  }
  // Compras agrupadas: el PDF de la factura vale para todas las líneas del grupo
  const urlPorGrupo = new Map<string, string>();
  for (const p of purchases) if (p.grupo_id && receiptUrls[p.id]) urlPorGrupo.set(p.grupo_id, receiptUrls[p.id]);
  for (const p of purchases) if (p.grupo_id && !receiptUrls[p.id] && urlPorGrupo.has(p.grupo_id)) receiptUrls[p.id] = urlPorGrupo.get(p.grupo_id)!;

  // Instalaciones del cliente (la del proyecto se muestra en el Resumen)
  const { data: instData } = await db.from('installations')
    .select('id, nombre_instalacion, direccion, comuna, ciudad, distribuidora, tarifa, tension_suministro, potencia_contratada_kw, amperaje_a, consumo_promedio_mensual_kwh, customer_type, notas, is_active')
    .eq('client_id', project.client_id);
  const installations = ((instData ?? []) as (InstallationInfo & { is_active: boolean })[])
    .filter(i => i.is_active || i.id === project.installation_id);

  // Sugerencias de responsable (Gantt): iniciales ya usadas + usuarios del sistema
  const [{ data: respUsadas }, { data: usuarios }] = await Promise.all([
    db.from('project_stages').select('responsable').not('responsable', 'is', null).limit(500),
    db.from('users').select('name').eq('is_active', true),
  ]);
  const sugerenciasResp = [...new Set([
    ...(usuarios ?? []).map(u => iniciales(String(u.name ?? ''))).filter(Boolean),
    ...(respUsadas ?? []).map(r => String(r.responsable)),
  ])].sort();

  // Comprobantes de pago a proveedores (bucket privado → URL firmada)
  const comprobanteUrls: Record<string, string> = {};
  await Promise.all(purchases.filter(p => p.comprobante_path).map(async (p) => {
    const { data } = await db.storage.from('receipts').createSignedUrl(p.comprobante_path as string, 3600);
    if (data?.signedUrl) comprobanteUrls[p.id] = data.signedUrl;
  }));

  // Facturas de compra vinculadas a este proyecto (centro de costo).
  const { data: vinculadasRaw } = await db
    .from('expense_captures')
    .select('id, proveedor, folio, fecha, total')
    .eq('project_id', id)
    .neq('status', 'rechazado')
    .order('fecha', { ascending: false, nullsFirst: false });

  return (
    <>
      <ProjectDetail
        project={project}
        items={items}
        costs={costs}
        payments={payments}
        purchases={purchases}
        quoteItems={quoteItems}
        receiptUrls={receiptUrls}
        comisionTarjetaPct={comisionTarjetaPct}
        comprobanteUrls={comprobanteUrls}
        stages={stages}
        installations={installations}
        sugerenciasResp={sugerenciasResp}
      />
      <div className="px-4 sm:px-6 pb-8">
        <LinkInvoicesPanel projectId={id} vinculadas={vinculadasRaw ?? []} />
      </div>
    </>
  );
}
