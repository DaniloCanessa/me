'use client';

import { useState, useTransition, useEffect, useRef, Fragment } from 'react';
import { useRouter } from 'next/navigation';
import {
  updateProject, upsertProjectItem, deleteProjectItem,
  addProjectCost, deleteProjectCost, updateProjectCostApproval,
  reimportItemsFromQuote, importCostsAsPurchases,
  addProjectPayment, deleteProjectPayment, removePaymentInvoice,
  addProjectPurchase, updateProjectPurchase, deleteProjectPurchase, addMultiPurchaseInvoice,
} from '../actions';
import type { ProjectRow, ProjectItem, ProjectCost, ProjectPayment, ProjectPurchase, ProjectStage, AprobacionCosto } from '@/lib/db/projects';
import { COMISION_TARJETA_PCT_DEFAULT, totalConTarjeta, totalesVenta } from '@/lib/quote-terms';
import { costoConIva, costoSinIva, resumenCobro, comisionDePago, APROBACION_LABELS, APROBACION_CORTA, MOTIVO_LABELS } from '@/lib/project-money';
import PaymentInvoiceForm from './PaymentInvoiceForm';
import EditPaymentModal from './EditPaymentModal';
import AnticipoInvoiceForm from './AnticipoInvoiceForm';
import ComprobanteButton from './ComprobanteButton';
import PendingInvoicesPanel from './PendingInvoicesPanel';
import InstallationCard, { type InstallationInfo } from './InstallationCard';
import GanttTab from './GanttTab';
import { scheduleStages, subEstadoProyecto, finPlanificado, SUB_ESTADO_INFO } from '@/lib/gantt';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function clp(n: number) {
  return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(n);
}

function pct(n: number) { return `${n.toFixed(1)}%`; }

// ─── Constants ────────────────────────────────────────────────────────────────

const ESTADO_COLORS: Record<string, string> = {
  pendiente:    'bg-amber-100 text-amber-700',
  en_ejecucion: 'bg-blue-100 text-blue-700',
  completado:   'bg-green-100 text-green-700',
  cancelado:    'bg-gray-100 text-gray-500',
};

const ESTADO_LABELS: Record<string, string> = {
  pendiente:    'Pendiente',
  en_ejecucion: 'En ejecución',
  completado:   'Completado',
  cancelado:    'Cancelado',
};

const CATEGORIA_LABELS: Record<string, string> = {
  mano_de_obra: 'Mano de obra',
  materiales:   'Materiales',
  transporte:   'Transporte',
  subcontrato:  'Subcontrato',
  otro:         'Otro',
};

const METODO_LABELS: Record<string, string> = {
  transferencia: 'Transferencia',
  cheque:        'Cheque',
  efectivo:      'Efectivo',
  credito:       'Tarjeta de crédito',
  debito:        'Tarjeta de débito',
  otro:          'Otro',
};

type Tab = 'resumen' | 'gantt' | 'items' | 'compras' | 'costos' | 'pagos' | 'cuenta' | 'cotizacion';

type QuoteItem = { id: string; description: string; quantity: number; unit_price_clp: number; costo_proveedor_clp: number; total_clp: number; discount_percent: number };

// ─── AvanceBadge ──────────────────────────────────────────────────────────────

function AvanceBadge({ pct: p, overrun }: { pct: number; overrun: boolean }) {
  if (overrun) return (
    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-600">⚠ {p.toFixed(0)}%</span>
  );
  if (p >= 100) return (
    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">✓ 100%</span>
  );
  if (p === 0) return (
    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-500">○ 0%</span>
  );
  return (
    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-600">◑ {p.toFixed(0)}%</span>
  );
}

// ─── PurchaseForm ─────────────────────────────────────────────────────────────

function PurchaseForm({
  items,
  defaultItemId,
  openAnticipos,
  onSubmit,
  onCancel,
  isPending,
}: {
  items: ProjectItem[];
  defaultItemId: string | null;
  openAnticipos: ProjectPurchase[];
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  isPending: boolean;
}) {
  const [cantidad, setCantidad] = useState(1);
  const [precioUnitario, setPrecioUnitario] = useState(0);
  const [costoReferencia, setCostoReferencia] = useState(0);
  const [conIva, setConIva] = useState(false);
  const [tipo, setTipo] = useState<'factura' | 'anticipo'>('factura');
  const [settlesAnticipoId, setSettlesAnticipoId] = useState('');
  const [absorbs, setAbsorbs] = useState(true);
  const [selectedItemId, setSelectedItemId] = useState(defaultItemId || '');
  const totalLinea = Math.round(cantidad * precioUnitario);
  const showCostoReferencia = selectedItemId === ''; // Solo cuando "Sin ítem específico"
  // Avance de pago: costo cotizado del ítem (neto) y a qué % equivale esta compra
  const itemSel = items.find(i => i.id === (defaultItemId ?? selectedItemId));
  const costoItemNeto = itemSel ? Math.round((itemSel.costo_proveedor_clp || 0) * (itemSel.quantity || 0)) : 0;
  const totalNeto = conIva ? totalLinea / 1.19 : totalLinea;
  const pctDelItem = costoItemNeto > 0 ? (totalNeto / costoItemNeto) * 100 : 0;
  const [pctStr, setPctStr] = useState('');
  function aplicarPct(raw: string, iva = conIva) {
    setPctStr(raw);
    const p = parseFloat(raw.replace(',', '.'));
    if (!costoItemNeto || isNaN(p)) return;
    setCantidad(1);
    setPrecioUnitario(Math.round(costoItemNeto * (p / 100) * (iva ? 1.19 : 1)));
  }
  const purchaseConIvaLocal = (p: ProjectPurchase) => (p.con_iva ? p.monto_clp : Math.round(p.monto_clp * 1.19));
  return (
    <form onSubmit={onSubmit} className="flex flex-wrap gap-3 items-end">
      {defaultItemId !== null ? (
        <input type="hidden" name="project_item_id" value={defaultItemId} />
      ) : (
        <div className="w-52">
          <label className="text-xs text-gray-500 mb-1 block">Ítem</label>
          <select name="project_item_id" value={selectedItemId}
            onChange={e => {
              setSelectedItemId(e.target.value);
              // Limpiar costo de referencia cuando se selecciona un ítem específico
              if (e.target.value !== '') {
                setCostoReferencia(0);
              }
            }}
            className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0] bg-white">
            <option value="">Sin ítem específico</option>
            {items.map(item => (
              <option key={item.id} value={item.id}>{item.description}</option>
            ))}
          </select>
        </div>
      )}

      <div className="w-32">
        <label className="text-xs text-gray-500 mb-1 block">Tipo</label>
        <select name="tipo" value={tipo} onChange={e => setTipo(e.target.value as 'factura' | 'anticipo')}
          className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0] bg-white">
          <option value="factura">Factura</option>
          <option value="anticipo">Anticipo</option>
        </select>
      </div>

      {/* Ciclo anticipo→factura: una factura puede saldar un anticipo previo */}
      {tipo === 'factura' && openAnticipos.length > 0 && (
        <div className="w-full flex flex-wrap gap-3 items-end bg-amber-50/40 rounded-xl px-3 py-2 -mx-1">
          <div className="w-64">
            <label className="text-xs text-gray-500 mb-1 block">¿Salda un anticipo?</label>
            <select name="settles_anticipo_id" value={settlesAnticipoId}
              onChange={e => setSettlesAnticipoId(e.target.value)}
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0] bg-white">
              <option value="">No (factura independiente)</option>
              {openAnticipos.map(a => (
                <option key={a.id} value={a.id}>
                  Anticipo {clp(purchaseConIvaLocal(a))} · {a.fecha}{a.proveedor ? ` · ${a.proveedor}` : ''}
                </option>
              ))}
            </select>
          </div>
          {settlesAnticipoId && (
            <label className="flex items-center gap-2 text-xs text-gray-600 pb-2.5">
              <input type="checkbox" name="absorbs_anticipo" value="true"
                checked={absorbs} onChange={e => setAbsorbs(e.target.checked)}
                className="rounded border-gray-300 text-[#389fe0] focus:ring-[#389fe0]" />
              El monto de la factura ya incluye el anticipo (no contar dos veces)
            </label>
          )}
        </div>
      )}

      <div className="w-36">
        <label className="text-xs text-gray-500 mb-1 block">Proveedor</label>
        <input name="proveedor" placeholder="Vitel, Solis…"
          className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
      </div>

      <div className="w-28">
        <label className="text-xs text-gray-500 mb-1 block">Folio / N°</label>
        <input name="folio" placeholder="4521"
          className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
      </div>

      <div className="w-24">
        <label className="text-xs text-gray-500 mb-1 block">Cantidad</label>
        <input name="cantidad_comprada" type="number" step="0.01" required min={0}
          value={cantidad} onChange={e => { setCantidad(parseFloat(e.target.value) || 0); setPctStr(''); }}
          className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
      </div>

      {costoItemNeto > 0 && (
        <div className="w-24">
          <label className="text-xs text-gray-500 mb-1 block" title={`Costo cotizado del ítem: ${clp(costoItemNeto)} neto`}>% del ítem</label>
          <input type="text" inputMode="decimal" placeholder="Ej: 70"
            value={pctStr || (totalLinea > 0 ? pctDelItem.toFixed(1).replace('.', ',') : '')}
            onChange={e => aplicarPct(e.target.value)}
            onFocus={e => e.target.select()}
            className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
        </div>
      )}

      {showCostoReferencia && (
        <div className="w-32">
          <label className="text-xs text-gray-500 mb-1 block">Costo ref. s/IVA</label>
          <input name="costo_referencia_sin_iva" type="number" min={0}
            value={costoReferencia > 0 ? costoReferencia : ''}
            onChange={e => setCostoReferencia(parseFloat(e.target.value) || 0)}
            placeholder="Opcional"
            className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
        </div>
      )}

      <div className="w-28">
        <label className="text-xs text-gray-500 mb-1 block">IVA del precio</label>
        <select name="con_iva" value={String(conIva)}
          onChange={e => {
            const iva = e.target.value === 'true';
            setConIva(iva);
            if (pctStr) aplicarPct(pctStr, iva);
          }}
          className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0] bg-white">
          <option value="false">Neto (s/IVA)</option>
          <option value="true">Incluye IVA</option>
        </select>
      </div>

      <div className="w-32">
        <label className="text-xs text-gray-500 mb-1 block">Precio unit. {conIva ? 'c/IVA' : 's/IVA'}</label>
        <input name="precio_unitario_sin_iva" type="number" required min={0}
          value={precioUnitario > 0 ? precioUnitario : ''}
          onChange={e => { setPrecioUnitario(parseFloat(e.target.value) || 0); setPctStr(''); }}
          className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
      </div>

      {totalLinea > 0 && (
        <div className="w-32">
          <label className="text-xs text-gray-500 mb-1 block">Total {conIva ? 'c/IVA' : 's/IVA'}</label>
          <div className="w-full rounded-xl border border-gray-100 bg-gray-50 px-3 py-2 text-sm text-gray-600 tabular-nums">
            {clp(totalLinea)}
          </div>
          <input type="hidden" name="monto_clp" value={totalLinea} />
        </div>
      )}

      {showCostoReferencia && costoReferencia > 0 && precioUnitario > 0 && (
        <div className="w-32">
          <label className="text-xs text-gray-500 mb-1 block">Diferencia</label>
          <div className={`w-full rounded-xl border px-3 py-2 text-sm tabular-nums ${
            precioUnitario <= costoReferencia
              ? 'bg-green-50 border-green-200 text-green-700'
              : 'bg-red-50 border-red-200 text-red-600'
          }`}>
            {precioUnitario <= costoReferencia
              ? `-${clp(costoReferencia - precioUnitario)} ahorro`
              : `+${clp(precioUnitario - costoReferencia)} exceso`
            }
          </div>
        </div>
      )}

      <div className="w-36">
        <label className="text-xs text-gray-500 mb-1 block">Fecha</label>
        <input name="fecha" type="date" required
          defaultValue={new Date().toISOString().slice(0, 10)}
          className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
      </div>

      <div className="flex-1 min-w-32">
        <label className="text-xs text-gray-500 mb-1 block">Notas</label>
        <input name="notas" placeholder="Opcional"
          className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
      </div>

      <div className="w-56">
        <label className="text-xs text-gray-500 mb-1 block">Comprobante de pago (opcional)</label>
        <input name="comprobante" type="file" accept="application/pdf,image/*"
          className="w-full text-xs text-gray-500 file:mr-2 file:rounded-lg file:border-0 file:bg-blue-50 file:px-2 file:py-1.5 file:text-xs file:text-[#1d65c5]" />
      </div>

      <div className="flex gap-2">
        <button type="submit" disabled={isPending}
          className="bg-[#389fe0] hover:bg-[#1d65c5] disabled:opacity-50 text-white px-3 py-2 rounded-xl text-xs font-semibold transition-colors">
          {isPending ? '…' : 'Registrar'}
        </button>
        <button type="button" onClick={onCancel}
          className="border border-gray-200 text-gray-500 hover:bg-gray-50 px-3 py-2 rounded-xl text-xs transition-colors">
          Cancelar
        </button>
      </div>
    </form>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function ProjectDetail({
  project,
  items: initItems,
  costs: initCosts,
  payments: initPayments,
  purchases: initPurchases,
  quoteItems,
  receiptUrls = {},
  comisionTarjetaPct = COMISION_TARJETA_PCT_DEFAULT,
  comprobanteUrls = {},
  stages = [],
  sugerenciasResp = [],
  installations = [],
}: {
  project:    ProjectRow;
  items:      ProjectItem[];
  costs:      ProjectCost[];
  payments:   ProjectPayment[];
  purchases:  ProjectPurchase[];
  quoteItems: QuoteItem[];
  receiptUrls?: Record<string, string>;
  comisionTarjetaPct?: number;
  comprobanteUrls?: Record<string, string>;
  stages?: ProjectStage[];
  sugerenciasResp?: string[];
  installations?: InstallationInfo[];
}) {
  const router = useRouter();
  const [tab, setTab]               = useState<Tab>('resumen');
  const [items, setItems]           = useState<ProjectItem[]>(initItems);
  const [costs, setCosts]           = useState<ProjectCost[]>(initCosts);
  const [payments, setPayments]     = useState<ProjectPayment[]>(initPayments);
  const [purchases, setPurchases]   = useState<ProjectPurchase[]>(initPurchases);
  const [editingItem, setEditingItem] = useState<ProjectItem | null>(null);
  const [showAddItem, setShowAddItem] = useState(false);
  const [showAddCost, setShowAddCost] = useState(false);
  const [costSinIva, setCostSinIva]   = useState(0);
  const [costConIva, setCostConIva]   = useState(0);
  const [lastCostField, setLastCostField] = useState<'sin_iva' | 'con_iva'>('sin_iva');
  const [showAddPayment, setShowAddPayment] = useState(false);
  const [invoiceFor, setInvoiceFor]         = useState<string | null>(null);
  const [editingPayment, setEditingPayment] = useState<ProjectPayment | null>(null);
  const [anticipoInvoiceFor, setAnticipoInvoiceFor] = useState<string | null>(null);
  const [paymentError, setPaymentError]     = useState<string | null>(null);
  const esTarjeta = project.forma_pago === 'tarjeta';
  // % acordado al crear el proyecto; si no quedó guardado, el vigente.
  const pctTarjeta = project.comision_tarjeta_pct ?? comisionTarjetaPct;
  const [nuevoMetodo, setNuevoMetodo]       = useState(esTarjeta ? 'credito' : 'transferencia');
  const [aprobNuevo, setAprobNuevo]         = useState<AprobacionCosto>('pendiente');
  const [cobroNuevo, setCobroNuevo]         = useState('');
  const [costError, setCostError]           = useState<string | null>(null);
  const [showGlobalAdd, setShowGlobalAdd]   = useState(false);
  const [addingForItem, setAddingForItem]   = useState<string | null>(null);
  const [expandedItems, setExpandedItems]   = useState<Set<string>>(new Set());
  const [purchaseError, setPurchaseError]   = useState<string | null>(null);
  const [showMultiForm, setShowMultiForm]   = useState(false);
  const [multiTipo,     setMultiTipo]       = useState<'factura' | 'anticipo'>('factura');
  const [multiProv,     setMultiProv]       = useState('');
  const [multiFolio,    setMultiFolio]      = useState('');
  const [multiFecha,    setMultiFecha]      = useState(new Date().toISOString().slice(0, 10));
  const [multiMontos,   setMultiMontos]     = useState<Record<string, string>>({});
  const [multiCantidades, setMultiCantidades] = useState<Record<string, string>>({});
  const [multiSelected, setMultiSelected]   = useState<Record<string, boolean>>({});
  const [multiConIva,   setMultiConIva]     = useState(false);
  const [multiRut,      setMultiRut]        = useState('');
  const [multiPct,      setMultiPct]        = useState<Record<string, string>>({});
  const [multiError,    setMultiError]      = useState<string | null>(null);
  const multiPdfRef  = useRef<HTMLInputElement>(null);
  const multiCompRef = useRef<HTMLInputElement>(null);
  const [editingPurchase, setEditingPurchase] = useState<ProjectPurchase | null>(null);
  const [saved, setSaved] = useState(false);

  // Sincronizar estado local cuando el servidor actualiza (router.refresh)
  const _costIds     = initCosts.map(c => [c.id, c.aprobacion_cliente, c.cobro_clp].join('|')).join(',');
  // Incluye los campos editables y la factura: al editar o adjuntar, los IDs no cambian.
  const _paymentIds  = initPayments.map(p => [p.id, p.monto_clp, p.fecha, p.metodo, p.referencia, p.notas, p.comision_clp, p.factura?.id].join('|')).join(',');
  const _purchaseIds = initPurchases.map(p => p.id).join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setCosts(initCosts); },     [_costIds]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setPayments(initPayments); }, [_paymentIds]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setPurchases(initPurchases); }, [_purchaseIds]);

  const [isPending,         start]          = useTransition();
  const [isItemPending,     startItem]      = useTransition();
  const [isCostPending,     startCost]      = useTransition();
  const [isPaymentPending,  startPayment]   = useTransition();
  const [isPurchasePending, startPurchase]  = useTransition();
  const [isImporting,       startImport]    = useTransition();
  const [importError, setImportError]       = useState<string | null>(null);

  // ── Financiero ──────────────────────────────────────────────────────────────
  const IVA            = 1.19;
  // Lo que paga el cliente: mismo cálculo que el PDF "Estado de cuenta" (lib/project-money).
  // Cotización (neto → IVA → total) + adicionales aprobados + recargo si es con tarjeta.
  const cobro          = resumenCobro({ items, costs, payments, formaPago: project.forma_pago, pctTarjeta });
  const revenueItems   = cobro.cotizacion.total;                              // c/IVA, lo cotizado
  const extrasCobro    = cobro.extrasCobro;                                   // c/IVA, adicionales aprobados
  const revenueBase    = cobro.totalContado;                                  // c/IVA, precio contado
  const revenue        = cobro.total;                                         // c/IVA, lo que paga el cliente
  const recargoTarjeta = cobro.recargo;
  const costBase       = items.reduce((s, i) => s + i.costo_proveedor_clp * i.quantity, 0); // net
  // Todos los costos adicionales son costo nuestro; los aprobados se compensan con extrasCobro.
  const costExtra      = costs.reduce((s, c) => s + costoConIva(c), 0); // con IVA
  const costosPendientes = costs.filter(c => c.aprobacion_cliente === 'pendiente');
  const costExtraAsumido = costs.filter(c => c.aprobacion_cliente !== 'aprobado').reduce((s, c) => s + costoConIva(c), 0);
  // Monto de una compra con IVA: si con_iva ya viene incluido se usa tal cual; si no, se aplica ×1.19
  const purchaseConIva = (p: ProjectPurchase) => (p.con_iva ? p.monto_clp : Math.round(p.monto_clp * 1.19));
  const purchaseSinIva = (p: ProjectPurchase) => (p.con_iva ? Math.round(p.monto_clp / 1.19) : p.monto_clp);
  // Anticipos absorbidos por una factura (su monto ya está en la factura): no se
  // cuentan de nuevo en caja. La factura que los salda cuenta completa.
  const absorbedAnticipoIds = new Set(
    purchases.filter(p => p.tipo === 'factura' && p.absorbs_anticipo && p.settles_anticipo_id)
             .map(p => p.settles_anticipo_id as string),
  );
  const countsInCaja = (p: ProjectPurchase) => !absorbedAnticipoIds.has(p.id);
  // Anticipos aún no saldados por ninguna factura (ofrecibles al registrar una).
  const linkedAnticipoIds = new Set(
    purchases.filter(p => p.settles_anticipo_id).map(p => p.settles_anticipo_id as string),
  );
  const openAnticipos = purchases.filter(p => p.tipo === 'anticipo' && !linkedAnticipoIds.has(p.id));
  const totalComprado  = purchases.filter(countsInCaja).reduce((s, p) => s + purchaseConIva(p), 0); // con IVA
  // El ahorro solo es real al cerrar el proyecto: antes, lo no pagado es saldo pendiente.
  const proyectoConcluido = project.estado === 'completado';
  // Factura que salda cada anticipo (para mostrarla en la fila del anticipo)
  const facturaDeAnticipo = new Map(
    purchases.filter(p => p.settles_anticipo_id).map(p => [p.settles_anticipo_id as string, p]),
  );
  const totalDepositado = payments.reduce((s, p) => s + p.monto_clp, 0);    // c/IVA, lo recibido en la cuenta
  const totalComision  = payments.reduce((s, p) => s + (p.comision_clp ?? 0), 0); // solo la real
  // Cobrado = lo que pagó el cliente (depósito + comisión que retuvo Transbank)
  const totalCobrado   = cobro.totalPagado;
  const totalFacturado = payments.reduce((s, p) => s + (p.factura?.estado === 'anulada' ? 0 : (p.factura?.total_clp ?? 0)), 0);
  const totalFacturadoNeto = payments.reduce((s, p) => s + (p.factura?.estado === 'anulada' ? 0 : (p.factura?.neto_clp ?? 0)), 0);
  const porCobrar      = revenue - totalCobrado;
  // Comisión como costo: la de los pagos hechos + la que vendrá en lo que falta cobrar.
  const factorTarjeta  = 1 + (pctTarjeta / 100) * 1.19;
  const comisionPagos  = payments.reduce((s, p) => s + comisionDePago(p, pctTarjeta), 0);
  const comisionFutura = esTarjeta && porCobrar > 0 ? Math.round(porCobrar - porCobrar / factorTarjeta) : 0;
  const comisionCosto  = comisionPagos + comisionFutura;                     // c/IVA
  const comisionCostoSinIva = Math.round(comisionCosto / IVA);
  const cobradoPct     = revenue > 0 ? (totalCobrado / revenue) * 100 : 0;
  const compradoPct    = costBase > 0 ? (totalComprado / (costBase * IVA)) * 100 : 0;

  // Con IVA
  const costBaseIva    = Math.round(costBase * IVA);
  const costExtraIva   = costExtra;                      // ya calculado c/IVA
  const compradoIva    = totalComprado;
  const profitIva      = revenue - costBaseIva - costExtraIva - comisionCosto;
  const marginIvaPct   = revenue > 0 ? (profitIva / revenue) * 100 : 0;

  // Sin IVA
  const revenueSinIva  = Math.round(revenue / IVA);
  const costBaseSinIva = costBase;
  const costExtraSinIva= costs.reduce((s, c) => s + costoSinIva(c), 0); // neto
  const compradoSinIva = purchases.filter(countsInCaja).reduce((s, p) => s + purchaseSinIva(p), 0);
  const avanceTotalBruto = costBase > 0 ? (compradoSinIva / costBase) * 100 : 0;
  const avanceTotalPct = avanceTotalBruto > 100.5 ? avanceTotalBruto : Math.min(avanceTotalBruto >= 99.5 ? 100 : avanceTotalBruto, 100);
  const profitSinIva   = revenueSinIva - costBaseSinIva - costExtraSinIva - comisionCostoSinIva;
  const marginSinIvaPct= revenueSinIva > 0 ? (profitSinIva / revenueSinIva) * 100 : 0;
  const cobradoSinIva  = Math.round(totalCobrado / IVA);
  const porCobrarSinIva= Math.round(porCobrar / IVA);

  // Para compatibilidad con resto del código
  const profit         = profitIva;
  const marginPct      = marginIvaPct;

  // ── Toggle expand ───────────────────────────────────────────────────────────
  function toggleExpand(itemId: string) {
    setExpandedItems(prev => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }

  function expandAllItems() {
    const allItemIds = items.map(item => item.id);
    setExpandedItems(new Set(allItemIds));
  }

  function collapseAllItems() {
    setExpandedItems(new Set());
  }

  function toggleAllItems() {
    const allExpanded = items.every(item => expandedItems.has(item.id));
    if (allExpanded) {
      collapseAllItems();
    } else {
      expandAllItems();
    }
  }

  // ── Handlers ────────────────────────────────────────────────────────────────

  async function handleSaveProject(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => {
      await updateProject(project.id, fd);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      router.refresh();
    });
  }

  function handleDeleteItem(item: ProjectItem) {
    setItems(prev => prev.filter(i => i.id !== item.id));
    startItem(async () => {
      await deleteProjectItem(project.id, item.id);
      router.refresh();
    });
  }

  function handleUpsertItem(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startItem(async () => {
      await upsertProjectItem(project.id, fd);
      setEditingItem(null);
      setShowAddItem(false);
      router.refresh();
    });
  }

  function handleAddCost(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);

    // Determinar qué valor usar: usar el campo que tenga valor > 0
    const usarSinIva = costSinIva > 0 && costConIva === 0;
    const usarConIva = costConIva > 0 && costSinIva === 0;

    // Si ambos tienen valor, usar el que sea diferente del cálculo automático
    let montoFinal, conIvaFinal;
    if (usarSinIva || (!usarConIva && costSinIva > 0)) {
      montoFinal = costSinIva;
      conIvaFinal = false;
    } else {
      montoFinal = costConIva;
      conIvaFinal = true;
    }

    // Agregar valores calculados al FormData
    fd.set('monto_clp', String(montoFinal));
    fd.set('con_iva', String(conIvaFinal));
    const costoIva = conIvaFinal ? montoFinal : Math.round(montoFinal * 1.19);
    const cobroFinal = aprobNuevo === 'aprobado'
      ? (cobroNuevo.trim() === '' ? costoIva : Math.round(parseFloat(cobroNuevo) || 0))
      : null;
    fd.set('aprobacion_cliente', aprobNuevo);
    if (cobroFinal != null) fd.set('cobro_clp', String(cobroFinal)); else fd.delete('cobro_clp');

    const optimistic: ProjectCost = {
      id:          `temp-${Date.now()}`,
      project_id:  project.id,
      descripcion: fd.get('descripcion') as string,
      monto_clp:   montoFinal,
      con_iva:     conIvaFinal, // Incluir siempre
      categoria:   (fd.get('categoria') as string) || 'otro',
      notas:       (fd.get('notas') as string) || null,
      created_at:  new Date().toISOString(),
      aprobacion_cliente: aprobNuevo,
      cobro_clp:   cobroFinal,
      motivo:      ((fd.get('motivo') as string) || null) as ProjectCost['motivo'],
    };

    setCosts(prev => [...prev, optimistic]);
    setShowAddCost(false);
    setCostError(null);
    form.reset();
    // Limpiar estado local
    setCostSinIva(0);
    setCostConIva(0);
    setLastCostField('sin_iva');
    setAprobNuevo('pendiente');
    setCobroNuevo('');

    startCost(async () => {
      const res = await addProjectCost(project.id, fd);
      if (res?.error) {
        setCosts(prev => prev.filter(c => c.id !== optimistic.id));
        setCostError(res.error);
        return;
      }
      router.refresh();
    });
  }

  // Cambia la aprobación de un costo. Al aprobar sin monto propio se cobra lo que costó.
  function handleCostApproval(cost: ProjectCost, aprobacion: AprobacionCosto, cobro?: number | null) {
    const cobroFinal = aprobacion === 'aprobado'
      ? (cobro !== undefined ? cobro : (cost.cobro_clp ?? costoConIva(cost)))
      : (cost.cobro_clp ?? null);
    const prev = costs;
    setCosts(cs => cs.map(c => c.id === cost.id ? { ...c, aprobacion_cliente: aprobacion, cobro_clp: cobroFinal } : c));
    setCostError(null);
    startCost(async () => {
      const res = await updateProjectCostApproval(project.id, cost.id, aprobacion, cobroFinal);
      if (res?.error) { setCosts(prev); setCostError(res.error); return; }
      router.refresh();
    });
  }

  function handleDeleteCost(cost: ProjectCost) {
    setCosts(prev => prev.filter(c => c.id !== cost.id));
    startCost(async () => {
      await deleteProjectCost(project.id, cost.id);
      router.refresh();
    });
  }

  function handleAddPayment(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);

    const optimistic: ProjectPayment = {
      id: `temp-${Date.now()}`,
      project_id: project.id,
      monto_clp:  parseFloat(fd.get('monto_clp') as string) || 0,
      fecha:      fd.get('fecha') as string,
      metodo:     fd.get('metodo') as string,
      referencia: (fd.get('referencia') as string) || null,
      notas:      (fd.get('notas') as string) || null,
      created_at: new Date().toISOString(),
    };

    setPayments(prev => [optimistic, ...prev]);
    setShowAddPayment(false);
    form.reset();

    startPayment(async () => {
      const res = await addProjectPayment(project.id, fd);
      if (res?.error) {
        setPayments(prev => prev.filter(p => p.id !== optimistic.id));
        return;
      }
      router.refresh();
    });
  }

  function handleDeletePayment(payment: ProjectPayment) {
    setPaymentError(null);
    setPayments(prev => prev.filter(p => p.id !== payment.id));
    startPayment(async () => {
      const res = await deleteProjectPayment(project.id, payment.id);
      if (res?.error) {
        setPaymentError(res.error);
        setPayments(prev => [payment, ...prev.filter(p => p.id !== payment.id)]);
        return;
      }
      router.refresh();
    });
  }

  function handleRemoveInvoice(payment: ProjectPayment) {
    if (!payment.factura) return;
    if (!window.confirm(`¿Quitar la factura N° ${payment.factura.folio}? Se borra de Ventas (y del F29) junto con su PDF. El pago queda registrado.`)) return;
    setPaymentError(null);
    startPayment(async () => {
      const res = await removePaymentInvoice(project.id, payment.id);
      if (res?.error) { setPaymentError(res.error); return; }
      router.refresh();
    });
  }

  function handleAddPurchase(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const itemId = (fd.get('project_item_id') as string) || null;
    setPurchaseError(null);

    const cantidad = parseFloat(fd.get('cantidad_comprada') as string) || 1;
    const precioUnitario = parseFloat(fd.get('precio_unitario_sin_iva') as string) || 0;
    const costoReferencia = parseFloat(fd.get('costo_referencia_sin_iva') as string) || null;
    const montoTotal = cantidad * precioUnitario;

    const optimistic: ProjectPurchase = {
      id:                      `temp-${Date.now()}`,
      project_id:              project.id,
      project_item_id:         itemId || null,
      tipo:                    (fd.get('tipo') as 'factura' | 'anticipo') || 'factura',
      proveedor:               (fd.get('proveedor') as string) || null,
      folio:                   (fd.get('folio') as string) || null,
      cantidad_comprada:       cantidad,
      precio_unitario_sin_iva: precioUnitario,
      costo_referencia_sin_iva: costoReferencia,
      monto_clp:               montoTotal,
      con_iva:                 fd.get('con_iva') === 'true',
      fecha:                   fd.get('fecha') as string,
      notas:                  (fd.get('notas') as string) || null,
      created_at:             new Date().toISOString(),
      settles_anticipo_id:    (fd.get('settles_anticipo_id') as string) || null,
      absorbs_anticipo:        fd.get('absorbs_anticipo') === 'true',
    };

    setPurchases(prev => [optimistic, ...prev]);
    setShowGlobalAdd(false);
    setAddingForItem(null);
    if (itemId) setExpandedItems(prev => new Set([...prev, itemId]));
    form.reset();

    startPurchase(async () => {
      const res = await addProjectPurchase(project.id, fd);
      if (res?.error) {
        setPurchases(prev => prev.filter(p => p.id !== optimistic.id));
        setPurchaseError(res.error);
        return;
      }
      router.refresh();
    });
  }

  function handleDeletePurchase(purchase: ProjectPurchase) {
    setPurchases(prev => prev.filter(p => p.id !== purchase.id));
    startPurchase(async () => {
      await deleteProjectPurchase(project.id, purchase.id);
      router.refresh();
    });
  }

  function handleEditPurchase(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const purchaseId = fd.get('purchase_id') as string;

    const cantidad = parseFloat(fd.get('cantidad_comprada') as string) || 1;
    const precioUnitario = parseFloat(fd.get('precio_unitario_sin_iva') as string) || 0;
    const costoReferencia = parseFloat(fd.get('costo_referencia_sin_iva') as string) || null;
    const montoTotal = cantidad * precioUnitario;

    // Actualizar purchase localmente (optimistic)
    setPurchases(prev => prev.map(p => p.id === purchaseId ? {
      ...p,
      tipo: (fd.get('tipo') as 'factura' | 'anticipo') || 'factura',
      proveedor: (fd.get('proveedor') as string) || null,
      folio: (fd.get('folio') as string) || null,
      cantidad_comprada: cantidad,
      precio_unitario_sin_iva: precioUnitario,
      costo_referencia_sin_iva: costoReferencia,
      monto_clp: montoTotal,
      con_iva: fd.get('con_iva') === 'true',
      fecha: fd.get('fecha') as string,
      notas: (fd.get('notas') as string) || null,
    } : p));

    setEditingPurchase(null);

    startPurchase(async () => {
      const res = await updateProjectPurchase(project.id, purchaseId, fd);
      if (res?.error) {
        // Revertir en caso de error
        router.refresh();
        return;
      }
      router.refresh();
    });
  }

  // ── Factura con varios ítems ──
  // Costo cotizado del ítem (neto) y lo ya pagado (neto, sin anticipos absorbidos)
  const costoItemNeto = (item: ProjectItem) => Math.round(item.costo_proveedor_clp * item.quantity);
  const pagadoItemNeto = (itemId: string) => purchases
    .filter(p => p.project_item_id === itemId && !p.id.startsWith('temp-') && countsInCaja(p))
    .reduce((s, p) => s + purchaseSinIva(p), 0);
  const enModo = (neto: number, iva = multiConIva) => Math.round(iva ? neto * 1.19 : neto);

  // Sugerencia para una línea: sin pagos previos → cantidad cotizada × costo unitario;
  // con pagos parciales → 1 × saldo pendiente.
  function sugerencia(item: ProjectItem): { cantidad: string; precio: string } | null {
    const pagado = pagadoItemNeto(item.id);
    const pendiente = costoItemNeto(item) - pagado;
    if (pagado <= 0) return { cantidad: String(item.quantity), precio: String(enModo(item.costo_proveedor_clp)) };
    if (pendiente > 0) return { cantidad: '1', precio: String(enModo(pendiente)) };
    return null;
  }

  function toggleSelectItem(itemId: string) {
    const willBeSelected = !multiSelected[itemId];
    setMultiSelected(prev => ({ ...prev, [itemId]: willBeSelected }));
    if (!willBeSelected) return;
    const item = items.find(i => i.id === itemId);
    if (!item || multiMontos[itemId]) return;
    const sug = sugerencia(item) ?? { cantidad: String(item.quantity), precio: String(enModo(item.costo_proveedor_clp)) };
    setMultiCantidades(prev => ({ ...prev, [itemId]: sug.cantidad }));
    setMultiMontos(prev => ({ ...prev, [itemId]: sug.precio }));
  }

  function toggleSelectAll() {
    if (!items.some(item => !multiSelected[item.id])) { setMultiSelected({}); return; }
    const newSelected: Record<string, boolean> = {};
    const newMontos = { ...multiMontos };
    const newCantidades = { ...multiCantidades };
    items.forEach(item => {
      newSelected[item.id] = true;
      if (!newMontos[item.id]) {
        const sug = sugerencia(item) ?? { cantidad: String(item.quantity), precio: String(enModo(item.costo_proveedor_clp)) };
        newCantidades[item.id] = sug.cantidad;
        newMontos[item.id] = sug.precio;
      }
    });
    setMultiSelected(newSelected);
    setMultiMontos(newMontos);
    setMultiCantidades(newCantidades);
  }

  function selectItemsWithPendingAmount() {
    const newSelected: Record<string, boolean> = {};
    const newMontos: Record<string, string> = {};
    const newCantidades: Record<string, string> = {};
    items.forEach(item => {
      const sug = sugerencia(item);
      if (!sug) return;
      newSelected[item.id] = true;
      newCantidades[item.id] = sug.cantidad;
      newMontos[item.id] = sug.precio;
    });
    setMultiSelected(newSelected);
    setMultiMontos(newMontos);
    setMultiCantidades(newCantidades);
    setMultiPct({});
  }

  // % del costo cotizado del ítem → 1 × monto
  function aplicarPctMulti(item: ProjectItem, raw: string) {
    setMultiPct(prev => ({ ...prev, [item.id]: raw }));
    const pct = parseFloat(raw.replace(',', '.'));
    if (isNaN(pct)) return;
    setMultiCantidades(prev => ({ ...prev, [item.id]: '1' }));
    setMultiMontos(prev => ({ ...prev, [item.id]: String(enModo(costoItemNeto(item) * pct / 100)) }));
  }

  // Cambiar neto ↔ con IVA convierte los precios ya escritos
  function cambiarIvaMulti(iva: boolean) {
    if (iva === multiConIva) return;
    setMultiConIva(iva);
    setMultiMontos(prev => Object.fromEntries(Object.entries(prev).map(([k, v]) => {
      const n = parseInt(v.replace(/\D/g, ''), 10);
      if (!n) return [k, v];
      return [k, String(Math.round(iva ? n * 1.19 : n / 1.19))];
    })));
  }

  function cerrarMulti() {
    setShowMultiForm(false);
    setMultiSelected({});
    setMultiMontos({});
    setMultiCantidades({});
    setMultiPct({});
    setMultiError(null);
  }

  function handleAddMultiPurchase() {
    const lines = items
      .filter(item => multiSelected[item.id])
      .map(item => ({
        project_item_id:   item.id,
        cantidad_comprada: parseFloat(multiCantidades[item.id] ?? '1') || 0,
        precio_unitario:   parseInt((multiMontos[item.id] ?? '').replace(/\D/g, ''), 10) || 0,
      }))
      .filter(l => l.cantidad_comprada > 0 && l.precio_unitario > 0);
    if (!lines.length) return;

    const fd = new FormData();
    fd.append('lines', JSON.stringify(lines));
    fd.append('tipo', multiTipo);
    fd.append('proveedor', multiProv);
    fd.append('rut', multiRut);
    fd.append('folio', multiFolio);
    fd.append('fecha', multiFecha);
    fd.append('con_iva', String(multiConIva));
    const pdf = multiPdfRef.current?.files?.[0];
    if (pdf && multiTipo === 'factura') fd.append('factura_pdf', pdf);
    const comp = multiCompRef.current?.files?.[0];
    if (comp) fd.append('comprobante', comp);

    setMultiError(null);
    startPurchase(async () => {
      const res = await addMultiPurchaseInvoice(project.id, fd);
      if (res?.error) { setMultiError(res.error); return; }
      cerrarMulti();
      setMultiProv('');
      setMultiRut('');
      setMultiFolio('');
      setMultiConIva(false);
      setMultiFecha(new Date().toISOString().slice(0, 10));
      setExpandedItems(prev => new Set([...prev, ...lines.map(l => l.project_item_id)]));
      router.refresh();
    });
  }

  function handleImportCosts() {
    setImportError(null);
    startImport(async () => {
      const res = await importCostsAsPurchases(project.id);
      if (res?.error) {
        setImportError(res.error);
        return;
      }
      router.refresh();
    });
  }

  const TABS: { id: Tab; label: string }[] = [
    { id: 'resumen',    label: 'Resumen' },
    { id: 'items',      label: `Ítems (${items.length})` },
    { id: 'compras',    label: `Compras (${purchases.length})` },
    { id: 'costos',     label: `Costos adicionales (${costs.length})` },
    { id: 'pagos',      label: `Pagos recibidos (${payments.length})` },
    { id: 'gantt',      label: `Carta Gantt${stages.length ? ` (${stages.length})` : ''}` },
    { id: 'cuenta',     label: 'Cuenta corriente' },
    { id: 'cotizacion', label: 'Cotización original' },
  ];

  return (
    <div className="min-h-screen bg-gray-50">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="bg-white border-b border-gray-100 px-4 sm:px-6 py-4">
        <div className="max-w-screen-2xl mx-auto">
          <a href="/admin/projects" className="text-xs text-gray-400 hover:text-gray-600 mb-3 inline-block">← Proyectos</a>
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <h1 className="text-xl font-bold text-gray-900">{project.nombre}</h1>
              <div className="flex items-center gap-3 mt-1 flex-wrap">
                <a href={`/admin/clients/${project.client_id}`} className="text-sm text-[#389fe0] hover:underline">{project.client_name}</a>
                {project.quote_number && (
                  <a href={`/admin/quotes/${project.quote_id}`} className="text-xs font-mono text-gray-400 hover:underline">
                    {project.quote_number}
                  </a>
                )}
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                  esTarjeta ? 'bg-purple-50 text-purple-700' : project.forma_pago === 'contado' ? 'bg-gray-100 text-gray-600' : 'bg-amber-50 text-amber-700'
                }`} title="Se cambia en Resumen → Datos del proyecto">
                  {esTarjeta ? '💳 Pago con tarjeta' : project.forma_pago === 'contado' ? '💵 Pago contado' : 'Forma de pago sin definir'}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <a href={`/api/admin/projects/${project.id}/estado-cuenta`}
                title="PDF para el cliente: valor del proyecto, pagos recibidos y saldo a pagar"
                className="border border-[#389fe0] text-[#1d65c5] hover:bg-[#389fe0]/10 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors">
                📄 Estado de cuenta (PDF)
              </a>
              <span className={`px-3 py-1 rounded-full text-xs font-medium ${ESTADO_COLORS[project.estado]}`}>
                {ESTADO_LABELS[project.estado]}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ── KPIs financieros ───────────────────────────────────────────────── */}
      <div className="bg-white border-b border-gray-100 px-4 sm:px-6 py-4">
        <div className={`max-w-screen-2xl mx-auto grid grid-cols-2 sm:grid-cols-4 ${comisionCosto > 0 ? 'lg:grid-cols-9' : 'lg:grid-cols-8'} gap-4`}>
          {([
            { label: 'Ingresos',           ci: revenue,       si: revenueSinIva,  isPct: false, color: 'text-gray-900' },
            { label: 'Costo cotizado',     ci: costBaseIva,   si: costBaseSinIva, isPct: false, color: 'text-gray-500' },
            { label: 'Comprado real',      ci: compradoIva,   si: compradoSinIva, isPct: false, color: compradoPct > 100 ? 'text-red-600' : 'text-emerald-700' },
            { label: 'Costos adicionales', ci: costExtraIva,  si: costExtraSinIva,isPct: false, color: 'text-red-600' },
            ...(comisionCosto > 0 ? [{ label: 'Comisión Transbank', ci: comisionCosto, si: comisionCostoSinIva, isPct: false, color: 'text-red-600' }] : []),
            { label: 'Utilidad bruta',     ci: profitIva,     si: profitSinIva,   isPct: false, color: profitIva >= 0 ? 'text-green-700' : 'text-red-600' },
            { label: 'Margen',             ci: marginIvaPct,  si: marginSinIvaPct,isPct: true,  color: marginIvaPct >= 0 ? 'text-green-700' : 'text-red-600' },
            { label: 'Cobrado',            ci: totalCobrado,  si: cobradoSinIva,  isPct: false, color: 'text-[#1d65c5]' },
            { label: 'Por cobrar',         ci: porCobrar,     si: porCobrarSinIva,isPct: false, color: porCobrar > 0 ? 'text-amber-600' : 'text-green-700' },
          ] as { label: string; ci: number; si: number; isPct: boolean; color: string }[]).map(kpi => (
            <div key={kpi.label} className="text-center">
              <p className="text-xs text-gray-400 mb-1">{kpi.label}</p>
              <p className={`text-sm font-bold ${kpi.color}`}>
                {kpi.isPct ? pct(kpi.ci) : clp(kpi.ci)}
              </p>
              <p className="text-sm text-gray-400 mt-0.5">
                {kpi.isPct ? pct(kpi.si) : clp(kpi.si)} <span className="text-gray-300">s/IVA</span>
              </p>
            </div>
          ))}
        </div>

        <div className="max-w-screen-2xl mx-auto mt-3 flex flex-col gap-1.5">
          {revenue > 0 && (
            <div className="flex items-center gap-2">
              <div className="flex-1 bg-gray-100 rounded-full h-1.5 overflow-hidden">
                <div className="h-full bg-[#389fe0] rounded-full transition-all" style={{ width: `${Math.min(cobradoPct, 100)}%` }} />
              </div>
              <span className="text-xs text-gray-400 shrink-0 w-36 text-right">{cobradoPct.toFixed(0)}% cobrado</span>
            </div>
          )}
          {costBase > 0 && (
            <div className="flex items-center gap-2">
              <div className="flex-1 bg-gray-100 rounded-full h-1.5 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${compradoPct > 100 ? 'bg-red-400' : 'bg-emerald-500'}`}
                  style={{ width: `${Math.min(compradoPct, 100)}%` }}
                />
              </div>
              <span className="text-xs text-gray-400 shrink-0 w-36 text-right">{compradoPct.toFixed(0)}% compras ejecutadas</span>
            </div>
          )}
          {esTarjeta && revenue > 0 && (
            <p className="text-xs text-purple-700">
              💳 Pago con tarjeta: Ingresos = <b className="tabular-nums">{clp(revenue)}</b> = precio contado {clp(revenueBase)} + recargo Transbank {clp(recargoTarjeta)} ({pctTarjeta.toFixed(2).replace('.', ',')}% + IVA).
              La comisión que cobra Transbank se resta como costo{comisionFutura > 0 ? ' (estimada para lo que falta cobrar)' : ''}.
            </p>
          )}
          {extrasCobro > 0 && (
            <p className="text-xs text-gray-500">
              Ingresos incluyen <b className="tabular-nums">{clp(extrasCobro)}</b> de costos adicionales aprobados por el cliente.
            </p>
          )}
          {costosPendientes.length > 0 && (
            <button type="button" onClick={() => setTab('costos')} className="text-left text-xs text-amber-700 hover:underline">
              ⏳ {costosPendientes.length} costo{costosPendientes.length === 1 ? '' : 's'} adicional{costosPendientes.length === 1 ? '' : 'es'} pendiente{costosPendientes.length === 1 ? '' : 's'} de aprobación del cliente
              ({clp(costosPendientes.reduce((s, c) => s + costoConIva(c), 0))}): por ahora restan de la utilidad.
            </button>
          )}
        </div>
      </div>

      {/* ── Tabs ───────────────────────────────────────────────────────────── */}
      <div className="bg-white border-b border-gray-100">
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 flex gap-0 overflow-x-auto">
          {TABS.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                tab === t.id ? 'border-[#389fe0] text-[#389fe0]' : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-6">

        {/* ═══ RESUMEN ══════════════════════════════════════════════════════ */}
        {tab === 'resumen' && (() => {
          const sched = project.fecha_inicio ? scheduleStages(stages, project.fecha_inicio) : [];
          const { subEstado, atrasoMax, avance } = subEstadoProyecto(sched, { estadoProyecto: project.estado, fechaTermino: project.fecha_termino });
          const finPlan = finPlanificado(sched);
          const info = SUB_ESTADO_INFO[subEstado];
          return (
            <div className="bg-white rounded-2xl border border-gray-100 p-5 mb-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Planificación</p>
                <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${info.cls}`}>{info.dot} {info.label}</span>
                {atrasoMax > 0 && <span className="text-xs text-red-600">Atraso máx. {atrasoMax} día{atrasoMax === 1 ? '' : 's'} hábil{atrasoMax === 1 ? '' : 'es'}</span>}
                <button type="button" onClick={() => setTab('gantt')}
                  className="ml-auto text-xs font-semibold text-white bg-[#389fe0] hover:bg-[#1d65c5] px-3 py-2 rounded-xl transition-colors">
                  📊 {stages.length ? 'Ver carta Gantt' : 'Crear carta Gantt'}
                </button>
              </div>
              {stages.length > 0 && project.fecha_inicio ? (
                <>
                  <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                    <div className="h-full bg-[#389fe0]" style={{ width: `${avance}%` }} />
                  </div>
                  <p className="text-xs text-gray-500">
                    Avance <b className="text-gray-800">{avance}%</b> · {stages.length} etapa{stages.length === 1 ? '' : 's'}
                    {finPlan && <> · fin según etapas <b className="text-gray-800">{new Date(finPlan + 'T12:00:00').toLocaleDateString('es-CL')}</b></>}
                    {finPlan && project.fecha_termino && finPlan > project.fecha_termino && <span className="text-red-600"> (después de la fecha de término)</span>}
                  </p>
                </>
              ) : (
                <p className="text-xs text-gray-400">
                  {project.fecha_inicio ? 'Aún no hay etapas.' : 'Define la fecha de inicio y término abajo para planificar.'}
                </p>
              )}
            </div>
          );
        })()}

        {tab === 'resumen' && (
          <InstallationCard projectId={project.id} clientId={project.client_id}
            installationId={project.installation_id} installations={installations} />
        )}

        {tab === 'resumen' && (
          <div className="bg-white rounded-2xl border border-gray-100 p-6">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-4">Datos del proyecto</p>
            <form onSubmit={handleSaveProject} className="flex flex-col gap-4">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Nombre del proyecto</label>
                <input name="nombre" defaultValue={project.nombre} required
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Estado</label>
                <select name="estado" defaultValue={project.estado}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0] bg-white">
                  {Object.entries(ESTADO_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>{label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Forma de pago del cliente</label>
                <select name="forma_pago" defaultValue={project.forma_pago ?? ''}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0] bg-white">
                  {!project.forma_pago && <option value="">Sin definir</option>}
                  <option value="contado">Contado (transferencia, efectivo o cheque)</option>
                  <option value="tarjeta">Tarjeta (con recargo Transbank)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Fecha de inicio</label>
                  <input type="date" name="fecha_inicio" defaultValue={project.fecha_inicio ?? ''}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Fecha de término</label>
                  <input type="date" name="fecha_termino" defaultValue={project.fecha_termino ?? ''}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Notas</label>
                <textarea name="notas" defaultValue={project.notas ?? ''} rows={3} placeholder="Observaciones, estado de avance..."
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0] resize-none" />
              </div>
              <button type="submit" disabled={isPending}
                className="bg-[#389fe0] hover:bg-[#1d65c5] disabled:opacity-50 text-white px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors">
                {saved ? '✓ Guardado' : isPending ? 'Guardando…' : 'Guardar cambios'}
              </button>
            </form>
          </div>
        )}

        {/* ═══ ÍTEMS ════════════════════════════════════════════════════════ */}
        {tab === 'items' && (
          <div className="flex flex-col gap-4">
            <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Ítems de venta</p>
                <button onClick={() => { setShowAddItem(true); setEditingItem(null); }}
                  className="text-xs text-[#389fe0] hover:underline font-medium">+ Agregar ítem</button>
              </div>

              {items.length === 0 && !showAddItem ? (
                <p className="text-sm text-gray-400 text-center py-10">Sin ítems. Agrega o importa desde la cotización original.</p>
              ) : (
                <div className="overflow-x-auto"><table className="w-full text-sm min-w-[620px]">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100 text-xs text-gray-500">
                      <th className="text-left px-4 py-2 font-medium">Descripción</th>
                      <th className="text-right px-4 py-2 font-medium">Cant.</th>
                      <th className="text-right px-4 py-2 font-medium">P. unitario</th>
                      <th className="text-right px-4 py-2 font-medium">Costo</th>
                      <th className="text-right px-4 py-2 font-medium">Total c/IVA</th>
                      <th className="px-4 py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map(item => (
                      editingItem?.id === item.id ? (
                        <ItemForm key={item.id} item={item} onSubmit={handleUpsertItem} onCancel={() => setEditingItem(null)} isPending={isItemPending} />
                      ) : (
                        <tr key={item.id} className="border-b border-gray-50 hover:bg-gray-50/50">
                          <td className="px-4 py-3 text-gray-800">{item.description}</td>
                          <td className="px-4 py-3 text-right text-gray-600">{item.quantity}</td>
                          <td className="px-4 py-3 text-right text-gray-600">{clp(item.unit_price_clp)}</td>
                          <td className="px-4 py-3 text-right text-gray-400">{clp(item.costo_proveedor_clp)}</td>
                          <td className="px-4 py-3 text-right font-semibold text-gray-900">{clp(item.total_clp)}</td>
                          <td className="px-4 py-3">
                            <div className="flex gap-3 justify-end">
                              <button onClick={() => { setEditingItem(item); setShowAddItem(false); }}
                                className="text-xs text-[#389fe0] hover:underline">Editar</button>
                              <button onClick={() => handleDeleteItem(item)}
                                className="text-xs text-red-400 hover:underline">Eliminar</button>
                            </div>
                          </td>
                        </tr>
                      )
                    ))}
                    {showAddItem && (
                      <ItemForm item={null} onSubmit={handleUpsertItem} onCancel={() => setShowAddItem(false)} isPending={isItemPending} />
                    )}
                  </tbody>
                </table></div>
              )}

              {items.length > 0 && (
                <div className="px-5 py-3 border-t border-gray-100 flex justify-end gap-6 text-sm">
                  <span className="text-gray-400">Subtotal ingresos:</span>
                  <span className="font-bold text-gray-900">{clp(revenueItems)}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══ COMPRAS ══════════════════════════════════════════════════════ */}
        {tab === 'compras' && (
          <div className="flex flex-col gap-4">
            <PendingInvoicesPanel projectId={project.id} purchases={purchases} items={items} comprobanteUrls={comprobanteUrls} />
            <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Compras por ítem</p>
                  {items.length > 0 && (
                    <button
                      onClick={toggleAllItems}
                      className="text-xs text-gray-400 hover:text-[#389fe0] font-medium transition-colors"
                      title={items.every(item => expandedItems.has(item.id)) ? "Contraer todas" : "Expandir todas"}
                    >
                      {items.every(item => expandedItems.has(item.id)) ? "▼ Contraer todas" : "▶ Expandir todas"}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => {
                      setShowMultiForm(true);
                      setShowGlobalAdd(false);
                      setAddingForItem(null);
                      setMultiSelected({});
                      setMultiMontos({});
                      setMultiCantidades({});
                      setMultiPct({});
                      setMultiError(null);
                    }}
                    className="text-xs text-[#389fe0] hover:underline font-medium">
                    + Factura con varios ítems
                  </button>
                  <button
                    onClick={() => { setShowGlobalAdd(v => !v); setAddingForItem(null); }}
                    className="text-xs text-gray-500 hover:underline font-medium">
                    + Un ítem
                  </button>
                </div>
              </div>

              {purchaseError && (
                <div className="px-5 py-2 bg-red-50 border-b border-red-100">
                  <p className="text-xs text-red-600">Error: {purchaseError}</p>
                </div>
              )}

              {showGlobalAdd && (
                <div className="px-5 py-4 border-b border-gray-100 bg-blue-50/30">
                  <p className="text-xs font-medium text-gray-500 mb-3">Nueva compra</p>
                  <PurchaseForm
                    items={items}
                    defaultItemId={null}
                    openAnticipos={openAnticipos}
                    onSubmit={handleAddPurchase}
                    onCancel={() => setShowGlobalAdd(false)}
                    isPending={isPurchasePending}
                  />
                </div>
              )}

              {items.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-10">
                  Sin ítems. Agrega ítems al proyecto primero.
                </p>
              ) : (
                <div className="overflow-x-auto"><table className="w-full text-sm min-w-[620px]">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100 text-xs text-gray-500">
                      <th className="text-left px-4 py-2 font-medium">Ítem</th>
                      <th className="text-right px-4 py-2 font-medium">Costo cotizado</th>
                      <th className="text-right px-4 py-2 font-medium">Monto comprado</th>
                      <th className="text-right px-4 py-2 font-medium">Diferencia precio</th>
                      <th className="text-right px-4 py-2 font-medium" title="Pagado neto ÷ costo cotizado neto del ítem">Avance de pago</th>
                      <th className="px-4 py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map(item => {
                      const itemPurchases = purchases.filter(p => p.project_item_id === item.id);

                      const cantidadCotizada = item.quantity;
                      const cantidadComprada = itemPurchases.reduce((s, p) => s + (p.cantidad_comprada || 0), 0);

                      // Cálculos por MONTO — todo en neto para comparar contra costo cotizado.
                      // countsInCaja: un anticipo absorbido por su factura no se cuenta dos veces.
                      const costoCotizado = item.costo_proveedor_clp * item.quantity;
                      const montoComprado = itemPurchases.filter(countsInCaja).reduce((s, p) => s + purchaseSinIva(p), 0);
                      const diferenciaMonto = montoComprado - costoCotizado;

                      // Avance de pago: monto pagado ÷ costo cotizado. Sin costo cotizado
                      // no hay contra qué comparar → se cae al conteo de unidades.
                      const avanceBruto = costoCotizado > 0
                        ? (montoComprado / costoCotizado) * 100
                        : cantidadCotizada > 0 ? (cantidadComprada / cantidadCotizada) * 100 : 0;
                      // Tolerancia de 0,5% por redondeos del IVA al registrar con IVA incluido
                      const overrun = avanceBruto > 100.5;
                      const avancePct = overrun ? avanceBruto : Math.min(avanceBruto >= 99.5 ? 100 : avanceBruto, 100);

                      const isExpanded = expandedItems.has(item.id);

                      return (
                        <Fragment key={item.id}>
                          <tr
                            onClick={() => toggleExpand(item.id)}
                            className={`border-b cursor-pointer ${isExpanded ? 'border-blue-100 bg-blue-50/20' : 'border-gray-50 hover:bg-gray-50/50'}`}
                          >
                            <td className="px-4 py-3 text-gray-800">
                              <span className="mr-2 text-gray-400 text-xs select-none">{isExpanded ? '▼' : '▶'}</span>
                              <div>
                                <p>{item.description}</p>
                                <p className="text-xs text-gray-400 mt-0.5">
                                  {cantidadComprada}/{cantidadCotizada} unidades
                                </p>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right text-gray-500">{costoCotizado > 0 ? clp(costoCotizado) : '—'}</td>
                            <td className="px-4 py-3 text-right font-medium text-gray-700">{clp(montoComprado)}</td>
                            <td className={`px-4 py-3 text-right font-medium ${
                              diferenciaMonto > 0 ? 'text-red-600'
                                : diferenciaMonto < 0 ? (proyectoConcluido ? 'text-green-600' : 'text-gray-400 text-xs')
                                : 'text-gray-500'
                            }`}>
                              {diferenciaMonto > 0
                                ? `+${clp(diferenciaMonto)} exceso`
                                : diferenciaMonto < 0
                                  ? (proyectoConcluido ? `-${clp(Math.abs(diferenciaMonto))} ahorro` : `${clp(Math.abs(diferenciaMonto))} por pagar`)
                                  : '—'}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <AvanceBadge pct={avancePct} overrun={overrun} />
                            </td>
                            <td className="px-4 py-3 text-right" onClick={e => e.stopPropagation()}>
                              <button
                                onClick={() => {
                                  setAddingForItem(addingForItem === item.id ? null : item.id);
                                  if (!isExpanded) toggleExpand(item.id);
                                  setShowGlobalAdd(false);
                                }}
                                className="text-xs text-[#389fe0] hover:underline"
                              >
                                + Agregar
                              </button>
                            </td>
                          </tr>

                          {isExpanded && (
                            <>
                              {itemPurchases.length === 0 && addingForItem !== item.id && (
                                <tr className="bg-gray-50/40">
                                  <td colSpan={6} className="px-10 py-2 text-xs text-gray-400 italic">
                                    Sin compras registradas — haz clic en "+ Agregar" para registrar.
                                  </td>
                                </tr>
                              )}

                              {itemPurchases.map(purchase => (
                                <Fragment key={purchase.id}>
                                {editingPurchase?.id === purchase.id ? (
                                  <PurchaseEditForm
                                    key={purchase.id}
                                    purchase={purchase}
                                    colSpan={6}
                                    onSubmit={handleEditPurchase}
                                    onCancel={() => setEditingPurchase(null)}
                                    isPending={isPurchasePending}
                                  />
                                ) : (
                                <tr key={purchase.id} className="bg-gray-50/40 border-b border-gray-100/60">
                                  <td className="pl-10 pr-4 py-2.5 text-xs text-gray-600" colSpan={2}>
                                    <span className="text-gray-300 mr-2">└</span>
                                    <span className="text-gray-400 mr-2">
                                      {new Date(purchase.fecha + 'T12:00:00').toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' })}
                                    </span>
                                    <span className={`inline-block px-1.5 py-0.5 rounded text-xs font-medium mr-2 ${
                                      purchase.tipo === 'factura' ? 'bg-blue-50 text-blue-600' : 'bg-amber-50 text-amber-600'
                                    }`}>
                                      {purchase.tipo === 'factura' ? 'Factura' : 'Anticipo'}
                                    </span>
                                    {purchase.proveedor && (
                                      <span className="font-medium text-gray-700 mr-2">{purchase.proveedor}</span>
                                    )}
                                    {purchase.folio && (
                                      <span className="font-mono text-gray-400 mr-2">#{purchase.folio}</span>
                                    )}
                                    {purchase.tipo === 'anticipo' && facturaDeAnticipo.get(purchase.id) && (
                                      <span className="inline-block px-1.5 py-0.5 rounded text-xs font-medium mr-2 bg-green-50 text-green-700">
                                        Facturado #{facturaDeAnticipo.get(purchase.id)?.folio}
                                      </span>
                                    )}
                                    {purchase.grupo_id && (
                                      <span className="inline-block px-1.5 py-0.5 rounded text-xs mr-2 bg-blue-50 text-blue-600"
                                        title="Parte de una compra con varios ítems: factura y comprobante se comparten">
                                        🔗 {purchases.filter(x => x.grupo_id === purchase.grupo_id).length} ítems
                                      </span>
                                    )}
                                    {purchase.tipo === 'factura' && !purchase.folio && (
                                      <span className="inline-block px-1.5 py-0.5 rounded text-xs mr-2 bg-amber-50 text-amber-700">factura pendiente</span>
                                    )}
                                    {purchase.tipo === 'factura' && purchase.settles_anticipo_id && (
                                      <span className="inline-block px-1.5 py-0.5 rounded text-xs mr-2 bg-gray-100 text-gray-500">salda anticipo</span>
                                    )}
                                    {purchase.notas && (
                                      <span className="text-gray-400 italic">{purchase.notas}</span>
                                    )}
                                  </td>
                                  <td className="px-4 py-2.5 text-right text-xs text-gray-500">
                                    {purchase.cantidad_comprada || 1} × {clp(purchase.precio_unitario_sin_iva || 0)}
                                    {purchase.con_iva && <span className="ml-1 text-amber-600 font-medium">c/IVA</span>}
                                  </td>
                                  <td className="px-4 py-2.5 text-right text-xs font-semibold text-gray-800">
                                    {clp(purchase.monto_clp)}
                                  </td>
                                  <td></td>
                                  <td className="px-4 py-2.5 text-right" onClick={e => e.stopPropagation()}>
                                    <div className="flex gap-3 justify-end items-center">
                                      {!purchase.id.startsWith('temp-') && (
                                        <ComprobanteButton projectId={project.id} purchaseId={purchase.id}
                                          url={comprobanteUrls[purchase.id] ?? null} onChange={() => router.refresh()} />
                                      )}
                                      {receiptUrls[purchase.id] && (
                                        <a href={receiptUrls[purchase.id]} target="_blank" rel="noopener noreferrer"
                                          className="text-xs text-gray-400 hover:text-[#389fe0]" title="Ver factura / boleta">📎</a>
                                      )}
                                      {purchase.tipo === 'anticipo' && !facturaDeAnticipo.has(purchase.id) && !purchase.id.startsWith('temp-') && (
                                        <button
                                          onClick={() => setAnticipoInvoiceFor(anticipoInvoiceFor === purchase.id ? null : purchase.id)}
                                          className="text-xs text-[#389fe0] hover:underline font-medium"
                                        >
                                          + Adjuntar factura
                                        </button>
                                      )}
                                      <button
                                        onClick={() => setEditingPurchase(purchase)}
                                        className="text-xs text-[#389fe0] hover:underline"
                                      >
                                        Editar
                                      </button>
                                      <button
                                        onClick={() => handleDeletePurchase(purchase)}
                                        className="text-xs text-red-400 hover:text-red-600"
                                      >
                                        ×
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                                )}
                                {anticipoInvoiceFor === purchase.id && (
                                  <tr className="bg-blue-50/30 border-b border-blue-100">
                                    <td colSpan={6} className="px-10 py-4">
                                      <AnticipoInvoiceForm
                                        projectId={project.id}
                                        anticipo={purchase}
                                        onCancel={() => setAnticipoInvoiceFor(null)}
                                        onDone={() => { setAnticipoInvoiceFor(null); router.refresh(); }}
                                      />
                                    </td>
                                  </tr>
                                )}
                                </Fragment>
                              ))}

                              {addingForItem === item.id && (
                                <tr className="bg-blue-50/30 border-b border-blue-100">
                                  <td colSpan={6} className="px-5 py-4">
                                    <PurchaseForm
                                      items={items}
                                      defaultItemId={item.id}
                                      openAnticipos={openAnticipos}
                                      onSubmit={handleAddPurchase}
                                      onCancel={() => setAddingForItem(null)}
                                      isPending={isPurchasePending}
                                    />
                                  </td>
                                </tr>
                              )}
                            </>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-gray-200 bg-gray-50">
                      <td className="px-4 py-3 text-sm font-semibold text-gray-700">TOTAL</td>
                      <td className="px-4 py-3 text-right font-semibold text-gray-500">{clp(costBase)}</td>
                      <td className="px-4 py-3 text-right font-bold text-gray-900">{clp(compradoSinIva)}</td>
                      <td className={`px-4 py-3 text-right font-bold ${
                        compradoSinIva - costBase > 0 ? 'text-red-600'
                          : compradoSinIva - costBase < 0 ? (proyectoConcluido ? 'text-green-600' : 'text-gray-400 text-xs font-medium')
                          : 'text-gray-500'
                      }`}>
                        {compradoSinIva - costBase > 0
                          ? `+${clp(compradoSinIva - costBase)} exceso`
                          : compradoSinIva - costBase < 0
                            ? (proyectoConcluido ? `-${clp(Math.abs(compradoSinIva - costBase))} ahorro` : `${clp(Math.abs(compradoSinIva - costBase))} por pagar`)
                            : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {costBase > 0
                          ? <AvanceBadge pct={avanceTotalPct} overrun={avanceTotalBruto > 100.5} />
                          : <span className="text-xs text-gray-400">—</span>}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table></div>
              )}
            </div>

            {/* Compras sin ítem asignado */}
            {purchases.filter(p => !p.project_item_id).length > 0 && (
              <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
                <div className="px-5 py-3 border-b border-gray-100">
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Sin ítem asignado</p>
                </div>
                <div className="overflow-x-auto"><table className="w-full text-sm min-w-[620px]">
                  <tbody>
                    {purchases.filter(p => !p.project_item_id).map(purchase => (
                      editingPurchase?.id === purchase.id ? (
                        <PurchaseEditForm
                          key={purchase.id}
                          purchase={purchase}
                          onSubmit={handleEditPurchase}
                          onCancel={() => setEditingPurchase(null)}
                          isPending={isPurchasePending}
                        />
                      ) : (
                        <tr key={purchase.id} className="border-b border-gray-50 hover:bg-gray-50/50">
                          <td className="px-4 py-3 text-xs text-gray-600">
                            {new Date(purchase.fecha + 'T12:00:00').toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' })}
                            {' · '}
                            <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${
                              purchase.tipo === 'factura' ? 'bg-blue-50 text-blue-600' : 'bg-amber-50 text-amber-600'
                            }`}>
                              {purchase.tipo === 'factura' ? 'Factura' : 'Anticipo'}
                            </span>
                            {purchase.proveedor && <span className="ml-2 font-medium text-gray-700">{purchase.proveedor}</span>}
                            {purchase.folio && <span className="ml-1 font-mono text-gray-400">#{purchase.folio}</span>}
                            <br />
                            <span className="text-gray-400 text-xs">
                              {purchase.cantidad_comprada || 1} × {clp(purchase.precio_unitario_sin_iva || 0)}
                              {purchase.con_iva && <span className="ml-1 text-amber-600 font-medium">c/IVA</span>}
                              {purchase.costo_referencia_sin_iva && (
                                <>
                                  {' '}
                                  <span className={`ml-2 font-medium ${
                                    purchase.precio_unitario_sin_iva <= purchase.costo_referencia_sin_iva
                                      ? 'text-green-600'
                                      : 'text-red-600'
                                  }`}>
                                    (ref: {clp(purchase.costo_referencia_sin_iva)} -
                                    {purchase.precio_unitario_sin_iva <= purchase.costo_referencia_sin_iva
                                      ? ` ahorro ${clp(purchase.costo_referencia_sin_iva - purchase.precio_unitario_sin_iva)}`
                                      : ` exceso ${clp(purchase.precio_unitario_sin_iva - purchase.costo_referencia_sin_iva)}`
                                    })
                                  </span>
                                </>
                              )}
                            </span>
                            {purchase.notas && <span className="ml-2 text-gray-400 italic">{purchase.notas}</span>}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-gray-800">{clp(purchase.monto_clp)}</td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex gap-3 justify-end items-center">
                              {!purchase.id.startsWith('temp-') && (
                                <ComprobanteButton projectId={project.id} purchaseId={purchase.id}
                                  url={comprobanteUrls[purchase.id] ?? null} onChange={() => router.refresh()} />
                              )}
                              {receiptUrls[purchase.id] && (
                                <a href={receiptUrls[purchase.id]} target="_blank" rel="noopener noreferrer"
                                  className="text-xs text-gray-400 hover:text-[#389fe0]" title="Ver factura / boleta">📎</a>
                              )}
                              <button onClick={() => setEditingPurchase(purchase)}
                                className="text-xs text-[#389fe0] hover:underline">Editar</button>
                              <button onClick={() => handleDeletePurchase(purchase)}
                                className="text-xs text-red-400 hover:text-red-600">Eliminar</button>
                            </div>
                          </td>
                        </tr>
                      )
                    ))}
                  </tbody>
                </table></div>
              </div>
            )}
          </div>
        )}

        {/* ═══ MODAL FACTURA MULTI-ÍTEM ════════════════════════════════════ */}
        {showMultiForm && (() => {
          const totalMulti = items
            .filter(item => multiSelected[item.id])
            .reduce((s, item) => {
              const cantidad = parseFloat(multiCantidades[item.id] ?? '1') || 1;
              const precioUnitario = parseInt((multiMontos[item.id] ?? '').replace(/\D/g, ''), 10) || 0;
              return s + (cantidad * precioUnitario);
            }, 0);
          const linesCount = items.filter(item =>
            multiSelected[item.id] &&
            (parseFloat(multiCantidades[item.id] ?? '1') || 0) > 0 &&
            (parseInt((multiMontos[item.id] ?? '').replace(/\D/g, ''), 10) || 0) > 0
          ).length;

          return (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm"
              onClick={cerrarMulti}
            >
              <div
                className="bg-white rounded-2xl shadow-2xl w-full max-w-7xl mx-4 max-h-[90vh] flex flex-col"
                onClick={e => e.stopPropagation()}
              >
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100 shrink-0">
                  <p className="text-sm font-semibold text-gray-900">Registrar factura con varios ítems</p>
                  <button onClick={cerrarMulti} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
                </div>

                {/* Datos de la factura */}
                <div className="px-5 pt-4 pb-3 border-b border-gray-100 grid grid-cols-2 gap-3 shrink-0">
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">Tipo</label>
                    <select value={multiTipo} onChange={e => setMultiTipo(e.target.value as 'factura' | 'anticipo')}
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0] bg-white">
                      <option value="factura">Factura</option>
                      <option value="anticipo">Anticipo</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">Proveedor</label>
                    <input value={multiProv} onChange={e => setMultiProv(e.target.value)} placeholder="Vitel, Solis…"
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">Folio / N°</label>
                    <input value={multiFolio} onChange={e => setMultiFolio(e.target.value)} placeholder="4521"
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">Fecha</label>
                    <input type="date" value={multiFecha} onChange={e => setMultiFecha(e.target.value)}
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">RUT proveedor (opcional)</label>
                    <input value={multiRut} onChange={e => setMultiRut(e.target.value)} placeholder="76.123.456-7"
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">Precios ingresados</label>
                    <select value={String(multiConIva)} onChange={e => cambiarIvaMulti(e.target.value === 'true')}
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0] bg-white">
                      <option value="false">Netos (s/IVA)</option>
                      <option value="true">Incluyen IVA</option>
                    </select>
                  </div>
                  {multiTipo === 'factura' && (
                    <div>
                      <label className="text-xs text-gray-500 mb-1 block">PDF de la factura (opcional)</label>
                      <input ref={multiPdfRef} type="file" accept="application/pdf,image/*"
                        className="w-full text-xs text-gray-500 file:mr-2 file:rounded-lg file:border-0 file:bg-blue-50 file:px-2 file:py-1.5 file:text-xs file:text-[#1d65c5]" />
                    </div>
                  )}
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">Comprobante de pago (opcional)</label>
                    <input ref={multiCompRef} type="file" accept="application/pdf,image/*"
                      className="w-full text-xs text-gray-500 file:mr-2 file:rounded-lg file:border-0 file:bg-blue-50 file:px-2 file:py-1.5 file:text-xs file:text-[#1d65c5]" />
                  </div>
                  {multiTipo === 'factura' && (
                    <p className="col-span-2 text-[11px] text-gray-400">
                      Con N° de factura, queda registrada también en Facturas → Compras (una sola vez, por el total).
                    </p>
                  )}
                </div>

                {/* Tabla de ítems */}
                <div className="overflow-y-auto flex-1">
                  <div className="px-5 py-2.5 border-b border-gray-100 flex justify-between items-center">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={toggleSelectAll}
                        className="text-xs text-gray-500 hover:text-[#389fe0] font-medium"
                      >
                        {items.some(item => !multiSelected[item.id]) ? '☑ Seleccionar todos' : '☐ Deseleccionar todos'}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={selectItemsWithPendingAmount}
                      className="text-xs text-[#389fe0] hover:text-[#1d65c5] font-medium"
                    >
                      ☑ Seleccionar ítems con monto pendiente →
                    </button>
                  </div>
                  <div className="overflow-x-auto"><table className="w-full text-sm min-w-[620px]">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-100 text-xs text-gray-500">
                        <th className="text-center px-2 py-2.5 font-medium w-10">
                          <input
                            type="checkbox"
                            checked={items.length > 0 && items.every(item => multiSelected[item.id])}
                            onChange={toggleSelectAll}
                            className="rounded border-gray-300 text-[#389fe0] focus:ring-[#389fe0]"
                          />
                        </th>
                        <th className="text-left px-3 py-2.5 font-medium min-w-48">Ítem</th>
                        <th className="text-center px-2 py-2.5 font-medium w-16">Cant. cot.</th>
                        <th className="text-right px-2 py-2.5 font-medium w-24">Costo unit.</th>
                        <th className="text-right px-2 py-2.5 font-medium w-28">Total cotizado</th>
                        <th className="text-right px-2 py-2.5 font-medium w-28">Pagado (neto)</th>
                        <th className="text-center px-2 py-2.5 font-medium w-16" title="% del costo cotizado del ítem">%</th>
                        <th className="text-center px-2 py-2.5 font-medium w-20">Cant.</th>
                        <th className="text-right px-2 py-2.5 font-medium w-28">Precio unit. {multiConIva ? 'c/IVA' : 'neto'}</th>
                        <th className="text-right px-3 py-2.5 font-medium w-28">Total línea</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map(item => {
                        const cotizadoSinIva  = item.costo_proveedor_clp * item.quantity;
                        const compradoSinIva  = pagadoItemNeto(item.id);
                        const pendiente = Math.max(0, cotizadoSinIva - compradoSinIva);
                        const rawVal    = multiMontos[item.id] ?? '';
                        const numVal    = parseInt(rawVal.replace(/\D/g, ''), 10) || 0;

                        const isSelected = multiSelected[item.id];
                        const cantidad = parseFloat(multiCantidades[item.id] ?? '1') || 1;
                        const precioUnitario = parseInt((multiMontos[item.id] ?? '').replace(/\D/g, ''), 10) || 0;
                        const totalLinea = cantidad * precioUnitario;
                        const lineaNeto = multiConIva ? totalLinea / 1.19 : totalLinea;
                        const pctLinea = cotizadoSinIva > 0 ? (lineaNeto / cotizadoSinIva) * 100 : 0;

                        return (
                          <tr key={item.id} className={`border-b border-gray-50 hover:bg-gray-50/40 ${isSelected ? 'bg-blue-50/30' : ''}`}>
                            <td className="px-2 py-3 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelectItem(item.id)}
                                className="rounded border-gray-300 text-[#389fe0] focus:ring-[#389fe0]"
                              />
                            </td>
                            <td className="px-3 py-3 text-gray-800 max-w-48 truncate">{item.description}</td>
                            <td className="px-2 py-3 text-center text-blue-600 font-medium text-xs">{item.quantity}</td>
                            <td className="px-2 py-3 text-right text-blue-600 font-medium text-xs">{clp(item.costo_proveedor_clp)}</td>
                            <td className="px-2 py-3 text-right text-gray-400 text-xs">{cotizadoSinIva > 0 ? clp(cotizadoSinIva) : '—'}</td>
                            <td className="px-2 py-3 text-right text-gray-500 text-xs">
                              {clp(compradoSinIva)}
                              {cotizadoSinIva > 0 && compradoSinIva > 0 && (
                                <span className="block text-[10px] text-gray-400">{Math.round(compradoSinIva / cotizadoSinIva * 100)}%</span>
                              )}
                            </td>
                            <td className="px-2 py-2.5 text-center">
                              <input
                                type="text" inputMode="decimal"
                                value={multiPct[item.id] ?? (isSelected && totalLinea > 0 && cotizadoSinIva > 0 ? pctLinea.toFixed(1).replace('.', ',') : '')}
                                onChange={e => aplicarPctMulti(item, e.target.value)}
                                onFocus={e => e.target.select()}
                                disabled={!isSelected || cotizadoSinIva <= 0}
                                placeholder="%"
                                className={`w-full text-center border border-gray-200 rounded-lg px-1 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-[#389fe0] tabular-nums ${
                                  !isSelected ? 'bg-gray-100 text-gray-400' : ''
                                }`}
                              />
                            </td>
                            <td className="px-2 py-2.5 text-center">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={multiCantidades[item.id] ?? ''}
                                onChange={e => { setMultiCantidades(prev => ({ ...prev, [item.id]: e.target.value })); setMultiPct(prev => { const n = { ...prev }; delete n[item.id]; return n; }); }}
                                disabled={!isSelected}
                                className={`w-full text-center border border-gray-200 rounded-lg px-1 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-[#389fe0] ${
                                  !isSelected ? 'bg-gray-100 text-gray-400' : ''
                                }`}
                                placeholder="1"
                              />
                            </td>
                            <td className="px-2 py-2.5 text-right">
                              <div className="flex flex-col gap-1">
                                {pendiente > 0 && isSelected && (
                                  <button
                                    type="button"
                                    onClick={() => { setMultiCantidades(prev => ({ ...prev, [item.id]: '1' })); setMultiMontos(prev => ({ ...prev, [item.id]: String(enModo(pendiente)) })); setMultiPct(prev => { const n = { ...prev }; delete n[item.id]; return n; }); }}
                                    className="text-[9px] text-gray-400 hover:text-[#389fe0] whitespace-nowrap self-end"
                                    title={`Saldo pendiente: ${clp(enModo(pendiente))}`}
                                  >
                                    ↑ saldo
                                  </button>
                                )}
                                <input
                                  type="text" inputMode="numeric"
                                  value={numVal > 0 ? new Intl.NumberFormat('es-CL').format(numVal) : rawVal}
                                  placeholder={clp(enModo(item.costo_proveedor_clp))}
                                  onChange={e => { setMultiMontos(prev => ({ ...prev, [item.id]: e.target.value.replace(/\./g, '') })); setMultiPct(prev => { const n = { ...prev }; delete n[item.id]; return n; }); }}
                                  disabled={!isSelected}
                                  className={`w-full text-right border border-gray-200 rounded-lg px-1 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-[#389fe0] tabular-nums ${
                                    !isSelected ? 'bg-gray-100 text-gray-400' : ''
                                  }`}
                                />
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <span className={`text-sm font-semibold tabular-nums ${isSelected && totalLinea > 0 ? 'text-[#1d65c5]' : 'text-gray-400'}`}>
                                {isSelected && totalLinea > 0 ? clp(totalLinea) : '—'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      {(() => {
                        const neto = multiConIva ? Math.round(totalMulti / 1.19) : totalMulti;
                        const total = multiConIva ? totalMulti : neto + Math.round(neto * 0.19);
                        return (
                          <>
                            <tr className="border-t-2 border-gray-200 bg-gray-50 text-xs text-gray-500">
                              <td className="px-2 py-2"></td>
                              <td colSpan={8} className="px-3 py-2">Neto · IVA 19%</td>
                              <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{clp(neto)} · {clp(total - neto)}</td>
                            </tr>
                            <tr className="bg-gray-50">
                              <td className="px-2 py-3"></td>
                              <td colSpan={8} className="px-3 py-3 text-sm font-semibold text-gray-700">Total {multiTipo === 'factura' ? 'factura' : 'anticipo'} (c/IVA)</td>
                              <td className="px-3 py-3 text-right text-sm font-bold text-[#1d65c5] tabular-nums">{clp(total)}</td>
                            </tr>
                          </>
                        );
                      })()}
                    </tfoot>
                  </table></div>
                </div>

                {multiError && (
                  <p className="px-5 py-2 text-xs text-red-600 bg-red-50 border-t border-red-100">{multiError}</p>
                )}
                {/* Footer */}
                <div className="px-5 py-3 border-t border-gray-100 flex gap-3 shrink-0">
                  <button onClick={cerrarMulti}
                    className="flex-1 border border-gray-200 text-gray-600 hover:bg-gray-50 px-4 py-2.5 rounded-xl text-sm transition-colors">
                    Cancelar
                  </button>
                  <button
                    onClick={handleAddMultiPurchase}
                    disabled={isPurchasePending || linesCount === 0}
                    className="flex-1 bg-[#389fe0] hover:bg-[#1d65c5] disabled:opacity-50 text-white px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors"
                  >
                    {isPurchasePending ? 'Registrando…' : `Registrar ${linesCount > 0 ? linesCount : ''} compra${linesCount !== 1 ? 's' : ''}`}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {/* ═══ COSTOS ADICIONALES ═══════════════════════════════════════════ */}
        {tab === 'costos' && (
          <div className="flex flex-col gap-4">
            <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Costos de ejecución no cotizados</p>
                <button onClick={() => setShowAddCost(v => !v)}
                  className="text-xs text-[#389fe0] hover:underline font-medium">+ Agregar costo</button>
              </div>

              {showAddCost && (
                <form onSubmit={handleAddCost} className="px-5 py-4 border-b border-gray-100 bg-blue-50/30 flex flex-col gap-3">
                  {/* Campos ocultos para envío */}
                  <input type="hidden" name="monto_clp" value={lastCostField === 'sin_iva' ? costSinIva : costConIva} required />
                  <input type="hidden" name="con_iva" value={lastCostField === 'sin_iva' ? 'false' : 'true'} />

                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-3">
                      <label className="text-xs text-gray-500 mb-1 block">Descripción</label>
                      <input name="descripcion" required placeholder="ej: Cable adicional no cotizado"
                        className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
                    </div>
                    <div>
                      <label className="text-xs text-gray-500 mb-1 block">
                        Monto sin IVA (neto)
                        {lastCostField === 'sin_iva' && costSinIva > 0 && (
                          <span className="ml-1 text-blue-500 font-semibold">← Valor base</span>
                        )}
                      </label>
                      <input type="number" placeholder="0"
                        value={costSinIva > 0 ? costSinIva : ''}
                        onChange={(e) => {
                          const valor = parseFloat(e.target.value) || 0;
                          setCostSinIva(valor);
                          setCostConIva(Math.round(valor * 1.19));
                          setLastCostField('sin_iva');
                        }}
                        className={`w-full rounded-xl border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${
                          lastCostField === 'sin_iva' && costSinIva > 0
                            ? 'border-blue-300 bg-blue-50 focus:ring-blue-400'
                            : 'border-gray-200 focus:ring-[#389fe0]'
                        }`} />
                    </div>
                    <div>
                      <label className="text-xs text-gray-500 mb-1 block">
                        Monto con IVA
                        {lastCostField === 'con_iva' && costConIva > 0 && (
                          <span className="ml-1 text-blue-500 font-semibold">← Valor base</span>
                        )}
                      </label>
                      <input type="number" placeholder="0"
                        value={costConIva > 0 ? costConIva : ''}
                        onChange={(e) => {
                          const valor = parseFloat(e.target.value) || 0;
                          setCostConIva(valor);
                          setCostSinIva(Math.round(valor / 1.19));
                          setLastCostField('con_iva');
                        }}
                        className={`w-full rounded-xl border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${
                          lastCostField === 'con_iva' && costConIva > 0
                            ? 'border-blue-300 bg-blue-50 focus:ring-blue-400'
                            : 'border-gray-200 focus:ring-[#389fe0]'
                        }`} />
                    </div>
                    <div>
                      <label className="text-xs text-gray-500 mb-1 block">Categoría</label>
                      <select name="categoria"
                        className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0] bg-white">
                        {Object.entries(CATEGORIA_LABELS).map(([val, label]) => (
                          <option key={val} value={val}>{label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-gray-500 mb-1 block">Motivo</label>
                      <select name="motivo" defaultValue=""
                        className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0] bg-white">
                        <option value="">—</option>
                        {Object.entries(MOTIVO_LABELS).map(([val, label]) => (
                          <option key={val} value={val}>{label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-3 sm:col-span-2">
                      <label className="text-xs text-gray-500 mb-1 block">¿Lo aprueba el cliente?</label>
                      <div className="flex flex-wrap gap-2">
                        {(['pendiente', 'aprobado', 'rechazado'] as AprobacionCosto[]).map(a => (
                          <button key={a} type="button" onClick={() => setAprobNuevo(a)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                              aprobNuevo === a
                                ? a === 'aprobado' ? 'bg-green-600 border-green-600 text-white'
                                  : a === 'rechazado' ? 'bg-red-500 border-red-500 text-white'
                                  : 'bg-amber-500 border-amber-500 text-white'
                                : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                            }`}>
                            {APROBACION_LABELS[a]}
                          </button>
                        ))}
                      </div>
                    </div>
                    {aprobNuevo === 'aprobado' && (
                      <div className="col-span-3">
                        <label className="text-xs text-gray-500 mb-1 block">Monto a cobrar al cliente (con IVA)</label>
                        <input type="number" min={0} value={cobroNuevo} onChange={e => setCobroNuevo(e.target.value)}
                          placeholder={costConIva > 0 ? String(costConIva) : 'Igual al costo con IVA'}
                          className="w-full sm:w-64 rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
                        <p className="text-xs text-gray-400 mt-1">
                          Vacío = se cobra lo que costó{costConIva > 0 ? ` (${clp(costConIva)})` : ''}. Puedes agregarle margen.
                          {esTarjeta && ' Si paga con tarjeta, se le suma el recargo Transbank.'}
                        </p>
                      </div>
                    )}
                    {aprobNuevo === 'rechazado' && (
                      <p className="col-span-3 text-xs text-red-600">No se le cobra al cliente: el costo baja la utilidad del proyecto.</p>
                    )}
                    {aprobNuevo === 'pendiente' && (
                      <p className="col-span-3 text-xs text-amber-700">Mientras esté pendiente no se cobra y resta de la utilidad. Cámbialo en la tabla cuando el cliente responda.</p>
                    )}
                    <div className="col-span-3">
                      <label className="text-xs text-gray-500 mb-1 block">Notas (opcional)</label>
                      <input name="notas" placeholder="Descripción adicional"
                        className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button type="submit" disabled={isCostPending || (costSinIva === 0 && costConIva === 0)}
                      className="bg-[#389fe0] hover:bg-[#1d65c5] disabled:opacity-50 text-white px-4 py-2 rounded-xl text-sm font-semibold transition-colors">
                      {isCostPending ? 'Guardando…' : 'Agregar'}
                    </button>
                    <button type="button" onClick={() => {
                      setShowAddCost(false);
                      setCostSinIva(0);
                      setCostConIva(0);
                      setLastCostField('sin_iva');
                      setAprobNuevo('pendiente');
                      setCobroNuevo('');
                    }}
                      className="border border-gray-200 text-gray-500 hover:bg-gray-50 px-4 py-2 rounded-xl text-sm transition-colors">
                      Cancelar
                    </button>
                  </div>
                </form>
              )}

              {costError && (
                <p className="px-5 py-2 text-xs text-red-600 bg-red-50 border-b border-red-100">{costError}</p>
              )}

              {costs.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-10">Sin costos adicionales registrados.</p>
              ) : (
                <div className="overflow-x-auto"><table className="w-full text-sm min-w-[980px]">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100 text-xs text-gray-500">
                      <th className="text-left px-4 py-2 font-medium">Descripción</th>
                      <th className="text-left px-4 py-2 font-medium">Categoría / motivo</th>
                      <th className="text-left px-4 py-2 font-medium">Notas</th>
                      <th className="text-center px-4 py-2 font-medium">IVA</th>
                      <th className="text-right px-4 py-2 font-medium">Costo</th>
                      <th className="text-left px-4 py-2 font-medium">Cliente</th>
                      <th className="text-right px-4 py-2 font-medium">Se cobra</th>
                      <th className="px-4 py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {costs.map(cost => {
                      const conIva = cost.con_iva;
                      const montoConIva = costoConIva(cost);
                      const aprob = cost.aprobacion_cliente;
                      const temp = cost.id.startsWith('temp-');
                      return (
                        <tr key={cost.id} className="border-b border-gray-50 hover:bg-gray-50/50 align-top">
                          <td className="px-4 py-3 text-gray-800">{cost.descripcion}</td>
                          <td className="px-4 py-3 text-xs text-gray-500">
                            {CATEGORIA_LABELS[cost.categoria] ?? cost.categoria}
                            {cost.motivo && <span className="block text-gray-400">{MOTIVO_LABELS[cost.motivo]}</span>}
                          </td>
                          <td className="px-4 py-3 text-xs text-gray-400">{cost.notas ?? '—'}</td>
                          <td className="px-4 py-3 text-center">
                            <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${
                              conIva
                                ? 'bg-blue-50 text-blue-600'
                                : 'bg-amber-50 text-amber-600'
                            }`}>
                              {conIva ? 'Con IVA' : 'Sin IVA'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-red-600">
                            {clp(montoConIva)}
                            {!conIva && (
                              <div className="text-xs text-gray-400 font-normal">
                                (neto: {clp(cost.monto_clp)})
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {aprob ? (
                              <select value={aprob} disabled={temp || isCostPending}
                                onChange={e => handleCostApproval(cost, e.target.value as AprobacionCosto)}
                                className={`rounded-lg border px-2 py-1 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#389fe0] ${
                                  aprob === 'aprobado' ? 'border-green-200 bg-green-50 text-green-700'
                                  : aprob === 'rechazado' ? 'border-red-200 bg-red-50 text-red-600'
                                  : 'border-amber-200 bg-amber-50 text-amber-700'
                                }`}>
                                {(['pendiente', 'aprobado', 'rechazado'] as AprobacionCosto[]).map(a => (
                                  <option key={a} value={a}>{APROBACION_CORTA[a]}</option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-xs text-gray-400" title="Falta correr supabase/proyecto_forma_pago_costos_aprobacion.sql">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {aprob === 'aprobado' ? (
                              <input type="number" min={0} key={`${cost.id}-${cost.cobro_clp}`}
                                defaultValue={cost.cobro_clp ?? montoConIva} disabled={temp || isCostPending}
                                onBlur={e => {
                                  const v = Math.round(parseFloat(e.target.value));
                                  if (!Number.isFinite(v) || v < 0) { e.target.value = String(cost.cobro_clp ?? montoConIva); return; }
                                  if (v !== (cost.cobro_clp ?? montoConIva)) handleCostApproval(cost, 'aprobado', v);
                                }}
                                title="Monto con IVA que paga el cliente"
                                className="w-28 rounded-lg border border-gray-200 px-2 py-1 text-right text-sm font-semibold text-green-700 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
                            ) : (
                              <span className="text-xs text-gray-300">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <button onClick={() => handleDeleteCost(cost)}
                              className="text-xs text-red-400 hover:underline">Eliminar</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-gray-200 bg-red-50/30">
                      <td colSpan={4} className="px-4 py-3 text-sm text-gray-500 font-medium">
                        Total costos adicionales
                        <span className="block text-xs font-normal text-gray-400">
                          Lo asumimos (no aprobado o pendiente): {clp(costExtraAsumido)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-red-600">{clp(costExtra)}</td>
                      <td className="px-4 py-3 text-xs text-gray-500">Se cobra al cliente</td>
                      <td className="px-4 py-3 text-right font-bold text-green-700 tabular-nums">
                        {clp(extrasCobro)}
                        {esTarjeta && extrasCobro > 0 && (
                          <span className="block text-xs font-normal text-gray-400">con tarjeta {clp(totalConTarjeta(extrasCobro, pctTarjeta))}</span>
                        )}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table></div>
              )}
            </div>
          </div>
        )}

        {tab === 'gantt' && (
          <GanttTab
            projectId={project.id}
            fechaInicio={project.fecha_inicio}
            fechaTermino={project.fecha_termino}
            estadoProyecto={project.estado}
            stages={stages}
            sugerenciasResp={sugerenciasResp}
          />
        )}

        {/* ═══ PAGOS ════════════════════════════════════════════════════════ */}
        {tab === 'pagos' && (
          <div className="flex flex-col gap-4">
            <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Pagos recibidos</p>
                <div className="flex items-center gap-4">
                  <a href={`/api/admin/projects/${project.id}/estado-cuenta`}
                    className="text-xs text-[#389fe0] hover:underline font-medium">📄 Estado de cuenta (PDF)</a>
                  <button onClick={() => setShowAddPayment(v => !v)}
                    className="text-xs text-[#389fe0] hover:underline font-medium">+ Registrar pago</button>
                </div>
              </div>

              {showAddPayment && (
                <form onSubmit={handleAddPayment} className="px-5 py-4 border-b border-gray-100 bg-blue-50/30 flex flex-col gap-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-gray-500 mb-1 block">
                        {nuevoMetodo === 'credito' || nuevoMetodo === 'debito' ? 'Monto depositado por Transbank (CLP)' : 'Monto recibido (CLP)'}
                      </label>
                      <input name="monto_clp" type="number" required placeholder="0"
                        className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
                    </div>
                    <div>
                      <label className="text-xs text-gray-500 mb-1 block">Fecha</label>
                      <input name="fecha" type="date" required
                        defaultValue={new Date().toISOString().slice(0, 10)}
                        className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
                    </div>
                    <div>
                      <label className="text-xs text-gray-500 mb-1 block">Método</label>
                      <select name="metodo" value={nuevoMetodo} onChange={e => setNuevoMetodo(e.target.value)}
                        className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0] bg-white">
                        {Object.entries(METODO_LABELS).map(([val, label]) => (
                          <option key={val} value={val}>{label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-gray-500 mb-1 block">Referencia (opcional)</label>
                      <input name="referencia" placeholder="Nº transferencia, cheque…"
                        className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
                    </div>
                    <div className="col-span-2">
                      <label className="text-xs text-gray-500 mb-1 block">Notas (opcional)</label>
                      <input name="notas" placeholder="Descripción adicional"
                        className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button type="submit" disabled={isPaymentPending}
                      className="bg-[#389fe0] hover:bg-[#1d65c5] disabled:opacity-50 text-white px-4 py-2 rounded-xl text-sm font-semibold transition-colors">
                      {isPaymentPending ? 'Guardando…' : 'Registrar'}
                    </button>
                    <button type="button" onClick={() => setShowAddPayment(false)}
                      className="border border-gray-200 text-gray-500 hover:bg-gray-50 px-4 py-2 rounded-xl text-sm transition-colors">
                      Cancelar
                    </button>
                  </div>
                </form>
              )}

              {paymentError && (
                <p className="px-5 py-2 text-xs text-red-600 bg-red-50 border-b border-red-100">{paymentError}</p>
              )}

              {payments.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-10">Sin pagos registrados.</p>
              ) : (
                <div className="overflow-x-auto"><table className="w-full text-sm min-w-[760px]">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100 text-xs text-gray-500">
                      <th className="text-left px-4 py-2 font-medium">Fecha</th>
                      <th className="text-left px-4 py-2 font-medium">Método</th>
                      <th className="text-left px-4 py-2 font-medium">Referencia / notas</th>
                      <th className="text-left px-4 py-2 font-medium">Factura</th>
                      <th className="text-right px-4 py-2 font-medium">Comisión</th>
                      <th className="text-right px-4 py-2 font-medium">Recibido</th>
                      <th className="px-4 py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map(payment => (
                      <Fragment key={payment.id}>
                      <tr
                        onClick={(e) => {
                          if (payment.id.startsWith('temp-')) return;
                          if ((e.target as HTMLElement).closest('a,button')) return;
                          setEditingPayment(payment);
                        }}
                        title={payment.id.startsWith('temp-') ? undefined : 'Clic para editar el pago'}
                        className="group border-b border-gray-50 hover:bg-blue-50/40 align-top cursor-pointer">
                        <td className="px-4 py-3 text-gray-700 whitespace-nowrap">
                          {new Date(payment.fecha + 'T12:00:00').toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' })}
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-500">{METODO_LABELS[payment.metodo] ?? payment.metodo}</td>
                        <td className="px-4 py-3 text-xs text-gray-400">
                          {payment.referencia && <span className="font-mono block">{payment.referencia}</span>}
                          {payment.notas && <span className="block">{payment.notas}</span>}
                          {!payment.referencia && !payment.notas && '—'}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {payment.factura ? (
                            <div className="flex flex-col gap-0.5 tabular-nums">
                              <span className="font-semibold text-gray-700">
                                {payment.factura.doc_url ? (
                                  <a href={payment.factura.doc_url} target="_blank" rel="noopener noreferrer"
                                    className="text-[#1d65c5] hover:underline">N° {payment.factura.folio} ↗</a>
                                ) : <>N° {payment.factura.folio}</>}
                                {payment.factura.estado === 'anulada' && <span className="ml-1 text-red-500">(anulada)</span>}
                              </span>
                              <span className="text-gray-400">
                                Neto {clp(payment.factura.neto_clp)} · IVA {clp(payment.factura.iva_clp)}
                              </span>
                              <span className="text-gray-600">Total {clp(payment.factura.total_clp)}</span>
                            </div>
                          ) : payment.id.startsWith('temp-') ? (
                            <span className="text-gray-300">—</span>
                          ) : (
                            <button onClick={() => { setInvoiceFor(invoiceFor === payment.id ? null : payment.id); setPaymentError(null); }}
                              className="text-[#389fe0] hover:underline font-medium">+ Adjuntar factura</button>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right text-xs tabular-nums">
                          {(payment.comision_clp ?? 0) > 0
                            ? <span className="text-amber-700 font-semibold">{clp(payment.comision_clp ?? 0)}</span>
                            : <span className="text-gray-300">—</span>}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-[#1d65c5] tabular-nums">{clp(payment.monto_clp)}</td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {!payment.id.startsWith('temp-') && (
                            <button onClick={() => setEditingPayment(payment)}
                              className="text-xs text-[#389fe0] hover:underline mr-3 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity">
                              ✎ Editar
                            </button>
                          )}
                          {payment.factura ? (
                            <button onClick={() => handleRemoveInvoice(payment)}
                              className="text-xs text-red-400 hover:underline">Quitar factura</button>
                          ) : (
                            <button onClick={() => handleDeletePayment(payment)}
                              className="text-xs text-red-400 hover:underline">Eliminar</button>
                          )}
                        </td>
                      </tr>
                      {invoiceFor === payment.id && !payment.factura && (
                        <tr className="border-b border-gray-100">
                          <td colSpan={7} className="p-0">
                            <PaymentInvoiceForm
                              projectId={project.id}
                              payment={payment}
                              comisionTarjetaPct={comisionTarjetaPct}
                              onCancel={() => setInvoiceFor(null)}
                              onDone={() => { setInvoiceFor(null); router.refresh(); }}
                            />
                          </td>
                        </tr>
                      )}
                      </Fragment>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-gray-200 bg-blue-50/30">
                      <td colSpan={4} className="px-4 py-3 text-sm text-gray-500 font-medium">
                        Total recibido
                        {totalFacturado > 0 && (
                          <span className="block text-xs font-normal text-gray-400">
                            Facturado {clp(totalFacturado)} (neto {clp(totalFacturadoNeto)})
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-semibold text-amber-700 tabular-nums">
                        {totalComision > 0 ? clp(totalComision) : ''}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-[#1d65c5] tabular-nums">{clp(totalDepositado)}</td>
                      <td></td>
                    </tr>
                    {porCobrar > 0 && (
                      <tr className="bg-amber-50/40">
                        <td colSpan={5} className="px-4 py-3 text-sm text-amber-700 font-medium">
                          Por cobrar
                          {esTarjeta && (
                            <span className="block text-xs font-normal">
                              Lo que le falta pagar al cliente con tarjeta (incluye recargo Transbank)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-amber-700 tabular-nums">{clp(porCobrar)}</td>
                        <td></td>
                      </tr>
                    )}
                  </tfoot>
                </table></div>
              )}
            </div>
          </div>
        )}

        {editingPayment && (
          <EditPaymentModal
            projectId={project.id}
            payment={editingPayment}
            metodoLabels={METODO_LABELS}
            comisionTarjetaPct={comisionTarjetaPct}
            onClose={() => setEditingPayment(null)}
            onSaved={() => { setEditingPayment(null); router.refresh(); }}
          />
        )}

        {/* ═══ CUENTA CORRIENTE ═════════════════════════════════════════════ */}
        {tab === 'cuenta' && (() => {
          // Agrupar compras por factura SOLO cuando hay folio real (mismo tipo + proveedor + folio + fecha).
          // Compras sin folio se muestran individualmente — antes se fusionaban entre sí y "desaparecían" líneas.
          const groupedPurchases = purchases
            .filter(p => !p.id.startsWith('temp-') && countsInCaja(p))
            .reduce((groups, purchase) => {
              const key = purchase.folio
                ? `${purchase.tipo}-${purchase.proveedor || 'Sin proveedor'}-${purchase.folio}-${purchase.fecha}`
                : purchase.id;
              if (!groups[key]) {
                groups[key] = {
                  ...purchase,
                  monto_total: 0,
                  items_count: 0,
                };
              }

              // Monto con IVA: respeta el campo con_iva de cada compra
              groups[key].monto_total += purchaseConIva(purchase);
              groups[key].items_count += 1;
              return groups;
            }, {} as Record<string, any>);

          const movements: Array<{
            id: string; fecha: string; concepto: string;
            tipo: 'cobro' | 'gasto'; badge: string; badgeColor: string; monto: number;
          }> = [
            ...payments.map(p => ({
              id: p.id, fecha: p.fecha,
              concepto: `Pago cliente · ${METODO_LABELS[p.metodo] ?? p.metodo}${p.factura?.folio ? ` · Fact. ${p.factura.folio}` : ''}${p.referencia ? ` · ${p.referencia}` : ''}${p.comision_clp ? ` · comisión ${clp(p.comision_clp)}` : ''}`,
              tipo: 'cobro' as const, badge: 'Ingreso', badgeColor: 'bg-blue-50 text-blue-600',
              monto: p.monto_clp,
            })),
            ...Object.values(groupedPurchases).map((group: any) => ({
              id: group.id, fecha: group.fecha,
              concepto: [
                group.tipo === 'factura' ? 'Factura' : 'Anticipo',
                group.proveedor,
                group.folio ? `#${group.folio}` : null,
                group.items_count > 1 ? `(${group.items_count} ítems)` : null,
                group.absorbs_anticipo && group.settles_anticipo_id ? '(incluye anticipo)' : null,
                group.notas
              ].filter(Boolean).join(' · '),
              tipo: 'gasto' as const,
              badge: group.tipo === 'factura' ? 'Factura' : 'Anticipo',
              badgeColor: group.tipo === 'factura' ? 'bg-amber-50 text-amber-600' : 'bg-purple-50 text-purple-600',
              monto: group.monto_total,
            })),
            ...costs.filter(c => !c.id.startsWith('temp-')).map(c => {
              // Para costos nuevos: usar el campo con_iva
              // Para costos existentes: asumir que son sin IVA
              const montoConIva = costoConIva(c);

              return {
                id: c.id, fecha: c.created_at.slice(0, 10),
                concepto: `${c.descripcion}${c.aprobacion_cliente ? ` · ${APROBACION_CORTA[c.aprobacion_cliente]}` : ''}`,
                tipo: 'gasto' as const,
                badge: CATEGORIA_LABELS[c.categoria] ?? c.categoria,
                badgeColor: 'bg-red-50 text-red-600',
                monto: montoConIva, // siempre con IVA
              };
            }),
          ].sort((a, b) => a.fecha.localeCompare(b.fecha));

          const totalGastado  = totalComprado + costExtra;
          // Caja real: lo depositado en la cuenta menos lo gastado.
          const resultadoReal = totalDepositado - totalGastado;
          const margenRealPct = totalDepositado > 0 ? (resultadoReal / totalDepositado) * 100 : 0;

          return (
            <div className="flex flex-col gap-4">

              {/* KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {[
                  { label: 'Depositado',   value: clp(totalDepositado), sub: `${cobradoPct.toFixed(0)}% cobrado de ${clp(revenue)}`, color: 'text-[#1d65c5]' },
                  { label: 'Gastado',      value: clp(totalGastado),   sub: `${costBase > 0 ? ((totalGastado/costBase)*100).toFixed(0) : 0}% de ${clp(costBase)}`, color: 'text-red-600' },
                  { label: 'Por cobrar',   value: clp(Math.max(0, porCobrar)), sub: '', color: porCobrar > 0 ? 'text-amber-600' : 'text-green-600' },
                  { label: 'Resultado real', value: clp(resultadoReal), sub: `${margenRealPct.toFixed(1)}% margen`, color: resultadoReal >= 0 ? 'text-green-700' : 'text-red-600' },
                ].map(k => (
                  <div key={k.label} className="bg-white rounded-2xl border border-gray-100 p-4">
                    <p className="text-xs text-gray-400 mb-1">{k.label}</p>
                    <p className={`text-lg font-bold ${k.color}`}>{k.value}</p>
                    {k.sub && <p className="text-xs text-gray-400 mt-0.5">{k.sub}</p>}
                  </div>
                ))}
              </div>

              {/* Tabla de movimientos */}
              <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
                <div className="px-5 py-3 border-b border-gray-100">
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Movimientos</p>
                </div>

                {/* Línea de referencia */}
                <div className="px-5 py-3 border-b border-dashed border-gray-100 flex items-center justify-between bg-gray-50/60">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-500">Ref.</span>
                    <span className="text-sm text-gray-500">
                      Cotización {project.quote_number ?? ''}
                      {extrasCobro > 0 && <> {clp(revenueItems)} + adicionales aprobados {clp(extrasCobro)}</>}
                      {recargoTarjeta > 0 && <> + recargo tarjeta {clp(recargoTarjeta)}</>}
                    </span>
                  </div>
                  <span className="text-sm font-semibold text-gray-700">{clp(revenue)}</span>
                </div>

                {movements.length === 0 ? (
                  <p className="text-sm text-gray-400 text-center py-10">Sin movimientos registrados aún.</p>
                ) : (
                  <div className="overflow-x-auto"><table className="w-full text-sm min-w-[620px]">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-100 text-xs text-gray-500">
                        <th className="text-left px-5 py-2 font-medium">Fecha</th>
                        <th className="text-left px-4 py-2 font-medium">Concepto</th>
                        <th className="text-right px-4 py-2 font-medium text-[#1d65c5]">Ingresos</th>
                        <th className="text-right px-4 py-2 font-medium text-red-500">Egresos</th>
                        <th className="text-right px-5 py-2 font-medium text-gray-500">Saldo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        let saldo = 0;
                        return movements.map(m => {
                          saldo += m.tipo === 'cobro' ? m.monto : -m.monto;
                          const s = saldo;
                          return (
                            <tr key={m.id} className="border-b border-gray-50 hover:bg-gray-50/50">
                              <td className="px-5 py-3 text-xs text-gray-400 whitespace-nowrap">
                                {new Date(m.fecha + 'T12:00:00').toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' })}
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${m.badgeColor}`}>{m.badge}</span>
                                  <span className="text-sm text-gray-700">{m.concepto}</span>
                                  {receiptUrls[m.id] && (
                                    <a href={receiptUrls[m.id]} target="_blank" rel="noopener noreferrer"
                                      className="text-xs text-[#389fe0] hover:underline">📎 boleta</a>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right">
                                {m.tipo === 'cobro' && (
                                  <span className="text-sm font-semibold text-[#1d65c5]">+{clp(m.monto)}</span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right">
                                {m.tipo === 'gasto' && (
                                  <span className="text-sm font-semibold text-red-600">-{clp(m.monto)}</span>
                                )}
                              </td>
                              <td className="px-5 py-3 text-right">
                                <span className={`text-sm font-bold ${s >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                                  {clp(s)}
                                </span>
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-gray-200 bg-gray-50/60">
                        <td colSpan={2} className="px-5 py-3 text-xs font-medium text-gray-500 uppercase tracking-wide">Subtotal</td>
                        <td className="px-4 py-3 text-right font-bold text-[#1d65c5]">+{clp(totalDepositado)}</td>
                        <td className="px-4 py-3 text-right font-bold text-red-600">-{clp(totalGastado)}</td>
                        <td></td>
                      </tr>
                      <tr className={`border-t border-gray-200 ${resultadoReal >= 0 ? 'bg-green-50/50' : 'bg-red-50/50'}`}>
                        <td colSpan={2} className="px-5 py-3 text-sm font-semibold text-gray-700">Resultado real</td>
                        <td></td>
                        <td></td>
                        <td className={`px-5 py-3 text-right text-base font-bold ${resultadoReal >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                          {resultadoReal >= 0 ? '+' : ''}{clp(resultadoReal)}
                        </td>
                      </tr>
                    </tfoot>
                  </table></div>
                )}
              </div>
            </div>
          );
        })()}

        {/* ═══ COTIZACIÓN ORIGINAL ══════════════════════════════════════════ */}
        {tab === 'cotizacion' && (
          <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
            <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between gap-4 flex-wrap">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                Cotización original {project.quote_number ? `— ${project.quote_number}` : ''}
              </p>
              <div className="flex items-center gap-3">
                {project.quote_id && (
                  <>
                    <button
                      onClick={() => {
                        if (!confirm('¿Reemplazar los ítems actuales del proyecto con los de la cotización original?')) return;
                        setImportError(null);
                        startImport(async () => {
                          const res = await reimportItemsFromQuote(project.id);
                          if (res?.error) { setImportError(res.error); return; }
                          router.refresh();
                        });
                      }}
                      disabled={isImporting}
                      className="text-xs text-amber-600 hover:underline disabled:opacity-50 font-medium"
                    >
                      {isImporting ? 'Importando…' : '↺ Reimportar ítems'}
                    </button>
                    <button
                      onClick={() => {
                        if (!confirm('¿Importar los costos de referencia como compras? Esto creará compras automáticas basadas en los costos cotizados.')) return;
                        handleImportCosts();
                      }}
                      disabled={isImporting}
                      className="text-xs text-green-600 hover:underline disabled:opacity-50 font-medium"
                    >
                      {isImporting ? 'Importando…' : '📦 Importar costos como compras'}
                    </button>
                    <a href={`/admin/quotes/${project.quote_id}`} className="text-xs text-[#389fe0] hover:underline">
                      Abrir en editor →
                    </a>
                  </>
                )}
              </div>
            </div>
            {importError && (
              <p className="px-5 py-2 text-xs text-red-600 bg-red-50">{importError}</p>
            )}
            {quoteItems.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-10">Sin cotización vinculada.</p>
            ) : (
              <>
                <div className="overflow-x-auto"><table className="w-full text-sm min-w-[620px]">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100 text-xs text-gray-500">
                      <th className="text-left px-4 py-2 font-medium">Descripción</th>
                      <th className="text-right px-4 py-2 font-medium">Cant.</th>
                      <th className="text-right px-4 py-2 font-medium">P. unitario</th>
                      <th className="text-right px-4 py-2 font-medium">Costo</th>
                      <th className="text-right px-4 py-2 font-medium">Total c/IVA</th>
                    </tr>
                  </thead>
                  <tbody>
                    {quoteItems.map(item => (
                      <tr key={item.id} className="border-b border-gray-50">
                        <td className="px-4 py-3 text-gray-700">{item.description}</td>
                        <td className="px-4 py-3 text-right text-gray-600">{item.quantity}</td>
                        <td className="px-4 py-3 text-right text-gray-600">{clp(item.unit_price_clp)}</td>
                        <td className="px-4 py-3 text-right text-gray-400">{clp(item.costo_proveedor_clp)}</td>
                        <td className="px-4 py-3 text-right font-semibold text-gray-900">{clp(item.total_clp)}</td>
                      </tr>
                    ))}
                  </tbody>
                  {(() => {
                    // Mismo cálculo que la cotización y su PDF
                    const t = totalesVenta(quoteItems);
                    const conTarjeta = totalConTarjeta(t.total, pctTarjeta);
                    const elegido = 'bg-[#389fe0]/10';
                    return (
                      <tfoot>
                        <tr className="border-t border-gray-200">
                          <td colSpan={4} className="px-4 py-2 text-sm text-gray-500">Subtotal neto</td>
                          <td className="px-4 py-2 text-right text-gray-700 tabular-nums">{clp(t.neto)}</td>
                        </tr>
                        <tr>
                          <td colSpan={4} className="px-4 py-2 text-sm text-gray-500">IVA 19%</td>
                          <td className="px-4 py-2 text-right text-gray-700 tabular-nums">{clp(t.iva)}</td>
                        </tr>
                        <tr className={`border-t border-gray-200 ${!esTarjeta ? elegido : 'bg-gray-50'}`}>
                          <td colSpan={4} className="px-4 py-3 text-sm text-gray-700 font-medium">
                            💵 Total pago contado
                            {project.forma_pago === 'contado' && <span className="ml-2 text-xs text-[#1d65c5] font-semibold">← forma de pago del proyecto</span>}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-gray-900 tabular-nums">{clp(t.total)}</td>
                        </tr>
                        <tr className={esTarjeta ? elegido : 'bg-gray-50'}>
                          <td colSpan={4} className="px-4 py-3 text-sm text-gray-700 font-medium">
                            💳 Total pago con tarjeta
                            <span className="ml-1 text-xs font-normal text-gray-400">(recargo Transbank {pctTarjeta.toFixed(2).replace('.', ',')}% + IVA)</span>
                            {esTarjeta && <span className="ml-2 text-xs text-[#1d65c5] font-semibold">← forma de pago del proyecto</span>}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-gray-900 tabular-nums">{clp(conTarjeta)}</td>
                        </tr>
                      </tfoot>
                    );
                  })()}
                </table></div>
              </>
            )}
          </div>
        )}


      </div>
    </div>
  );
}

// ─── PurchaseEditForm ─────────────────────────────────────────────────────────────────

function PurchaseEditForm({
  purchase,
  onSubmit,
  onCancel,
  isPending,
  colSpan = 2,
}: {
  purchase: ProjectPurchase;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  isPending: boolean;
  colSpan?: number;
}) {
  const [cantidad, setCantidad] = useState(purchase.cantidad_comprada || 1);
  const [precioUnitario, setPrecioUnitario] = useState(purchase.precio_unitario_sin_iva || 0);
  const [costoReferencia, setCostoReferencia] = useState(purchase.costo_referencia_sin_iva || 0);
  const [conIva, setConIva] = useState(purchase.con_iva ?? false);
  const totalLinea = Math.round(cantidad * precioUnitario);

  return (
    <tr className="border-b border-blue-100 bg-blue-50/30">
      <td colSpan={colSpan} className="px-4 py-3">
        <form onSubmit={onSubmit} className="flex flex-wrap gap-3 items-end">
          <input type="hidden" name="purchase_id" value={purchase.id} />
          {/* Preserva el vínculo anticipo→factura al editar (se define al registrar) */}
          <input type="hidden" name="settles_anticipo_id" value={purchase.settles_anticipo_id || ''} />
          <input type="hidden" name="absorbs_anticipo" value={purchase.absorbs_anticipo ? 'true' : 'false'} />

          <div className="w-32">
            <label className="text-xs text-gray-500 mb-1 block">Tipo</label>
            <select name="tipo" defaultValue={purchase.tipo}
              className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#389fe0] bg-white">
              <option value="factura">Factura</option>
              <option value="anticipo">Anticipo</option>
            </select>
          </div>

          <div className="w-36">
            <label className="text-xs text-gray-500 mb-1 block">Proveedor</label>
            <input name="proveedor" defaultValue={purchase.proveedor || ''} placeholder="Vitel, Solis…"
              className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
          </div>

          <div className="w-28">
            <label className="text-xs text-gray-500 mb-1 block">Folio / N°</label>
            <input name="folio" defaultValue={purchase.folio || ''} placeholder="4521"
              className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
          </div>

          <div className="w-24">
            <label className="text-xs text-gray-500 mb-1 block">Cantidad</label>
            <input name="cantidad_comprada" type="number" step="0.01" required min={0}
              value={cantidad} onChange={e => setCantidad(parseFloat(e.target.value) || 0)}
              className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
          </div>

          <div className="w-32">
            <label className="text-xs text-gray-500 mb-1 block">Costo ref. s/IVA</label>
            <input name="costo_referencia_sin_iva" type="number" min={0}
              value={costoReferencia > 0 ? costoReferencia : ''}
              onChange={e => setCostoReferencia(parseFloat(e.target.value) || 0)}
              placeholder="Opcional"
              className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
          </div>

          <div className="w-28">
            <label className="text-xs text-gray-500 mb-1 block">IVA del precio</label>
            <select name="con_iva" value={String(conIva)}
              onChange={e => setConIva(e.target.value === 'true')}
              className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#389fe0] bg-white">
              <option value="false">Neto (s/IVA)</option>
              <option value="true">Incluye IVA</option>
            </select>
          </div>

          <div className="w-32">
            <label className="text-xs text-gray-500 mb-1 block">Precio unit. {conIva ? 'c/IVA' : 's/IVA'}</label>
            <input name="precio_unitario_sin_iva" type="number" required min={0}
              value={precioUnitario > 0 ? precioUnitario : ''}
              onChange={e => setPrecioUnitario(parseFloat(e.target.value) || 0)}
              className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
          </div>

          {totalLinea > 0 && (
            <div className="w-32">
              <label className="text-xs text-gray-500 mb-1 block">Total {conIva ? 'c/IVA' : 's/IVA'}</label>
              <div className="w-full rounded-xl border border-gray-100 bg-gray-50 px-3 py-1.5 text-xs text-gray-600 tabular-nums">
                {clp(totalLinea)}
              </div>
              <input type="hidden" name="monto_clp" value={totalLinea} />
            </div>
          )}

          {costoReferencia > 0 && precioUnitario > 0 && (
            <div className="w-32">
              <label className="text-xs text-gray-500 mb-1 block">Diferencia</label>
              <div className={`w-full rounded-xl border px-3 py-1.5 text-xs tabular-nums ${
                precioUnitario <= costoReferencia
                  ? 'bg-green-50 border-green-200 text-green-700'
                  : 'bg-red-50 border-red-200 text-red-600'
              }`}>
                {precioUnitario <= costoReferencia
                  ? `-${clp(costoReferencia - precioUnitario)}`
                  : `+${clp(precioUnitario - costoReferencia)}`
                }
              </div>
            </div>
          )}

          <div className="w-36">
            <label className="text-xs text-gray-500 mb-1 block">Fecha</label>
            <input name="fecha" type="date" required defaultValue={purchase.fecha}
              className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
          </div>

          <div className="flex-1 min-w-32">
            <label className="text-xs text-gray-500 mb-1 block">Notas</label>
            <input name="notas" defaultValue={purchase.notas || ''} placeholder="Opcional"
              className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
          </div>

          <div className="flex gap-2">
            <button type="submit" disabled={isPending}
              className="bg-[#389fe0] hover:bg-[#1d65c5] disabled:opacity-50 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors">
              {isPending ? '…' : 'Guardar'}
            </button>
            <button type="button" onClick={onCancel}
              className="border border-gray-200 text-gray-500 hover:bg-gray-50 px-3 py-1.5 rounded-lg text-xs transition-colors">
              Cancelar
            </button>
          </div>
        </form>
      </td>
    </tr>
  );
}

// ─── ItemForm ─────────────────────────────────────────────────────────────────

function ItemForm({ item, onSubmit, onCancel, isPending }: {
  item: ProjectItem | null;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  isPending: boolean;
}) {
  return (
    <tr className="border-b border-blue-100 bg-blue-50/30">
      <td colSpan={6} className="px-4 py-3">
        <form onSubmit={onSubmit} className="flex flex-wrap gap-3 items-end">
          {item && <input type="hidden" name="item_id" value={item.id} />}
          <input type="hidden" name="sort_order" value={item?.sort_order ?? 0} />
          <div className="flex-1 min-w-48">
            <label className="text-xs text-gray-500 mb-1 block">Descripción</label>
            <input name="description" required defaultValue={item?.description ?? ''}
              className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
          </div>
          <div className="w-20">
            <label className="text-xs text-gray-500 mb-1 block">Cantidad</label>
            <input name="quantity" type="number" step="0.01" required defaultValue={item?.quantity ?? 1}
              className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
          </div>
          <div className="w-32">
            <label className="text-xs text-gray-500 mb-1 block">P. unitario neto</label>
            <input name="unit_price_clp" type="number" required defaultValue={item?.unit_price_clp ?? 0}
              className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
          </div>
          <div className="w-32">
            <label className="text-xs text-gray-500 mb-1 block">Costo proveedor</label>
            <input name="costo_proveedor_clp" type="number" defaultValue={item?.costo_proveedor_clp ?? 0}
              className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
          </div>
          <div className="w-20">
            <label className="text-xs text-gray-500 mb-1 block">Descuento %</label>
            <input name="discount_percent" type="number" defaultValue={item?.discount_percent ?? 0}
              className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={isPending}
              className="bg-[#389fe0] hover:bg-[#1d65c5] disabled:opacity-50 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors">
              {isPending ? '…' : item ? 'Guardar' : 'Agregar'}
            </button>
            <button type="button" onClick={onCancel}
              className="border border-gray-200 text-gray-500 hover:bg-gray-50 px-3 py-1.5 rounded-lg text-xs transition-colors">
              Cancelar
            </button>
          </div>
        </form>
      </td>
    </tr>
  );
}
