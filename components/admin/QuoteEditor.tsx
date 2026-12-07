'use client';

import { useOptimistic, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import type { Quote, QuoteItem, QuoteStatus } from '@/lib/types';
import {
  upsertQuoteItem, deleteQuoteItem, updateQuoteItemDetalle, moveQuoteItem, reorderQuoteItems,
  updateQuoteHeader, updateQuoteStatus, deleteQuote, duplicateQuote,
} from '@/app/admin/quotes/actions';
import { createProjectFromQuote } from '@/app/admin/projects/actions';
import { getProductById } from '@/app/admin/products/actions';
import { fechaEmisionISO } from '@/lib/quote-date';
import { FORMAS_PAGO, totalConTarjeta, totalesVenta, COMISION_TARJETA_PCT_DEFAULT } from '@/lib/quote-terms';
import ProductEditForm, { type Product as FullProduct } from '@/app/admin/products/[id]/ProductEditForm';

// ─── Tipos locales ────────────────────────────────────────────────────────────

interface ProductOption {
  id: string;
  name: string;
  sku: string;
  category: string;
  costo_proveedor_clp: number;
  margen_pct: number | null;
  base_price_clp: number;
}

interface InstallationOption {
  id: string;
  nombre_instalacion: string;
  direccion?: string | null;
  comuna?: string | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function clp(n: number) {
  return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(n);
}

/**
 * Utilidad de un ítem: venta neta (con descuento) − costo, ambos × cantidad.
 * El % es sobre la VENTA (cuánto de cada peso cobrado es ganancia), no sobre
 * el costo como el margen con que se arma el precio. Sin costo → null.
 */
function utilidadItem(netoUnit: number, costoUnit: number, qty: number, descPct: number) {
  const venta = netoUnit * qty * (1 - descPct / 100);
  if (!(costoUnit > 0)) return { venta, costo: 0, utilidad: null as number | null, pctVenta: null as number | null };
  const costo = costoUnit * qty;
  const utilidad = venta - costo;
  return { venta, costo, utilidad, pctVenta: venta > 0 ? (utilidad / venta) * 100 : null };
}

function pct(n: number) {
  return `${n.toLocaleString('es-CL', { maximumFractionDigits: 1 })}%`;
}

function calcItem(costo: number, margen: number, qty: number, desc: number) {
  const neto     = costo * (1 + margen / 100);
  const conIva   = neto * 1.19;
  const subtotal = conIva * qty * (1 - desc / 100);
  return {
    neto:        Math.round(neto),
    margenPesos: Math.round(neto - costo),
    conIva:      Math.round(conIva),
    subtotal:    Math.round(subtotal),
  };
}

const STATUS_MAP: Record<QuoteStatus, { label: string; color: string; next?: QuoteStatus; nextLabel?: string }> = {
  draft:    { label: 'Borrador',  color: 'bg-gray-100 text-gray-600',   next: 'sent',     nextLabel: 'Enviada' },
  sent:     { label: 'Enviada',   color: 'bg-blue-100 text-blue-700',   next: 'accepted', nextLabel: 'Aceptada' },
  accepted: { label: 'Aceptada',  color: 'bg-green-100 text-green-700' },
  rejected: { label: 'Rechazada', color: 'bg-red-100 text-red-600' },
  expired:  { label: 'Vencida',   color: 'bg-amber-100 text-amber-700' },
};

// ─── Fila de ítem ─────────────────────────────────────────────────────────────

function ItemRow({
  item,
  quoteId,
  sortOrder,
  isFirst,
  isLast,
  drag,
}: {
  item: QuoteItem;
  quoteId: string;
  sortOrder: number;
  isFirst: boolean;
  isLast: boolean;
  /** Arrastrar y soltar: lo maneja la tabla (QuoteEditor). */
  drag: {
    draggable: boolean;
    isDragging: boolean;
    dropLine: 'before' | 'after' | null;
    onHandleDown: () => void;
    onDragStart: (e: React.DragEvent) => void;
    onDragOver: (e: React.DragEvent) => void;
    onDrop: (e: React.DragEvent) => void;
    onDragEnd: () => void;
  };
}) {
  const isFreeItem = item.product_id === null;
  const [costo,     setCosto]    = useState(item.costo_proveedor_clp);
  const [margenStr, setMargenStr]= useState(String(item.margen_pct ?? 0));
  const [freeNeto,  setFreeNeto] = useState(item.unit_price_clp);
  const [qtyStr,    setQtyStr]   = useState(String(Math.max(1, Math.round(item.quantity))));
  const [descStr,   setDescStr]  = useState(String(item.discount_percent));

  const margen = parseFloat(margenStr) || 0;
  const qty    = Math.max(1, parseInt(qtyStr) || 1);
  const desc   = parseFloat(descStr)   || 0;
  const [editing,  setEditing] = useState(false);
  const [isPending, start]     = useTransition();

  // Descripción opcional para el PDF: se activa con el check y se guarda al
  // salir del cuadro. Desmarcar el check la borra.
  const [conDetalle,  setConDetalle]  = useState(!!item.detalle);
  const [detalle,     setDetalle]     = useState(item.detalle ?? '');
  const [detalleMsg,  setDetalleMsg]  = useState<string | null>(null);
  const [savingDetalle, startDetalle] = useTransition();

  function saveDetalle(value: string | null) {
    if ((value?.trim() || null) === (item.detalle ?? null)) return;
    setDetalleMsg(null);
    startDetalle(async () => {
      const r = await updateQuoteItemDetalle(quoteId, item.id, value);
      setDetalleMsg(r.error ? `Error: ${r.error}` : 'Guardado');
    });
  }

  function toggleDetalle(checked: boolean) {
    setConDetalle(checked);
    if (!checked) {
      setDetalle('');
      saveDetalle(null);
    }
  }

  const calc = isFreeItem
    ? {
        neto:        freeNeto,
        margenPesos: Math.round(freeNeto - costo),
        conIva:      Math.round(freeNeto * 1.19),
        subtotal:    Math.round(freeNeto * 1.19 * qty * (1 - desc / 100)),
      }
    : calcItem(costo, margen, qty, desc);
  const util = utilidadItem(calc.neto, costo, qty, desc);

  function save() {
    const fd = new FormData();
    fd.set('item_id',            item.id);
    fd.set('quote_id',           quoteId);
    fd.set('product_id',         item.product_id ?? '');
    fd.set('description',        item.description);
    fd.set('quantity',           String(qty));
    fd.set('discount_percent',   String(desc));
    fd.set('sort_order',         String(sortOrder));
    if (isFreeItem) {
      fd.set('unit_price_direct',   String(Math.round(freeNeto * 1.19)));
      // Antes se mandaba '0' y editar un ítem libre borraba su costo en silencio.
      fd.set('costo_proveedor_clp', String(costo));
      fd.set('margen_pct',          '0');
    } else {
      fd.set('costo_proveedor_clp', String(costo));
      fd.set('margen_pct',         String(margen));
    }
    start(async () => { await upsertQuoteItem(quoteId, fd); setEditing(false); });
  }

  function move(dir: 'up' | 'down') {
    start(async () => { await moveQuoteItem(quoteId, item.id, dir); });
  }

  function remove() {
    if (!confirm('¿Eliminar este ítem?')) return;
    start(async () => { await deleteQuoteItem(quoteId, item.id); });
  }

  return (
    <tr
      draggable={drag.draggable}
      onDragStart={drag.onDragStart}
      onDragOver={drag.onDragOver}
      onDrop={drag.onDrop}
      onDragEnd={drag.onDragEnd}
      className={`border-b border-gray-50 text-sm ${isPending || drag.isDragging ? 'opacity-40' : ''} ${
        drag.dropLine === 'before' ? 'shadow-[inset_0_2px_0_#389fe0]' : drag.dropLine === 'after' ? 'shadow-[inset_0_-2px_0_#389fe0]' : ''
      }`}
    >
      {/* Orden: asa para arrastrar (escritorio) o flechas (móvil, donde arrastrar no funciona) */}
      <td className="pl-2 pr-0 py-3 align-top">
        <span
          onMouseDown={drag.onHandleDown}
          onMouseUp={drag.onDragEnd}
          title="Arrastra para cambiar el orden"
          aria-label="Arrastrar ítem"
          className="hidden md:flex w-5 h-6 items-center justify-center rounded text-gray-300 hover:text-[#389fe0] hover:bg-blue-50 cursor-grab active:cursor-grabbing select-none text-sm leading-none"
        >⠿</span>
        <div className="flex md:hidden flex-col items-center gap-0.5">
          <button type="button" onClick={() => move('up')} disabled={isFirst || isPending}
            title="Subir" aria-label="Subir ítem"
            className="w-5 h-5 rounded text-[10px] text-gray-400 hover:text-[#389fe0] hover:bg-blue-50 disabled:opacity-20 disabled:hover:bg-transparent disabled:hover:text-gray-400">▲</button>
          <button type="button" onClick={() => move('down')} disabled={isLast || isPending}
            title="Bajar" aria-label="Bajar ítem"
            className="w-5 h-5 rounded text-[10px] text-gray-400 hover:text-[#389fe0] hover:bg-blue-50 disabled:opacity-20 disabled:hover:bg-transparent disabled:hover:text-gray-400">▼</button>
        </div>
      </td>
      {/* Producto */}
      <td className="px-3 py-3 text-gray-900">
        <p className="font-medium">{item.description}</p>
        <label className="mt-1 inline-flex items-center gap-1.5 text-[11px] text-gray-400 hover:text-gray-600 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={conDetalle}
            onChange={(e) => toggleDetalle(e.target.checked)}
            disabled={savingDetalle}
            className="accent-[#389fe0]"
          />
          Agregar descripción
        </label>
        {conDetalle && (
          <div className="mt-1.5">
            <textarea
              value={detalle}
              onChange={(e) => { setDetalle(e.target.value); setDetalleMsg(null); }}
              onBlur={() => saveDetalle(detalle)}
              rows={3}
              autoFocus={!item.detalle}
              placeholder="Ej: Inversor híbrido 5 kW, 10 paneles de 700 W, estructura de aluminio, garantía 10 años…"
              className="w-full min-w-[220px] text-xs font-normal text-gray-700 border border-gray-200 rounded-lg px-2 py-1.5 resize-y focus:outline-none focus:border-[#389fe0]"
            />
            <p className="text-[10px] text-gray-400 mt-0.5">
              {savingDetalle ? 'Guardando…' : detalleMsg ?? 'Aparece en el PDF bajo el nombre del producto · se guarda al salir del cuadro'}
            </p>
          </div>
        )}
      </td>
      {/* Cantidad */}
      <td className="px-2 py-3 text-center">
        {editing ? (
          <input type="number" min="1" step="1" inputMode="numeric" value={qtyStr}
            onChange={(e) => setQtyStr(e.target.value.replace(/[^0-9]/g, ''))}
            className="w-14 text-center border border-gray-200 rounded px-1 py-0.5 text-xs focus:outline-none focus:border-[#389fe0]" />
        ) : (
          <span className="tabular-nums">{qty}</span>
        )}
      </td>
      {/* Utilidad — interno. Al editar: margen s/costo (catálogo) o costo (ítem libre). */}
      <td className="px-2 py-3 text-center bg-amber-50/30">
        {editing && (
          <div className="mb-1">
            {isFreeItem ? (
              <label className="flex flex-col items-center gap-0.5">
                <span className="text-[10px] text-amber-700">Costo unit.</span>
                <input type="text" inputMode="numeric"
                  value={costo > 0 ? new Intl.NumberFormat('es-CL').format(costo) : ''}
                  onChange={(e) => setCosto(parseInt(e.target.value.replace(/\D/g, ''), 10) || 0)}
                  className="w-24 text-right border border-gray-200 rounded px-1 py-0.5 text-xs focus:outline-none focus:border-[#389fe0]"
                  placeholder="0" />
              </label>
            ) : (
              <label className="flex flex-col items-center gap-0.5">
                <span className="text-[10px] text-amber-700">Margen s/costo</span>
                <input type="number" min="0" max="1000" step="0.5" value={margenStr}
                  onChange={(e) => setMargenStr(e.target.value)}
                  className="w-14 text-center border border-gray-200 rounded px-1 py-0.5 text-xs focus:outline-none focus:border-[#389fe0]" />
              </label>
            )}
          </div>
        )}
        {util.utilidad === null ? (
          <span className="text-[11px] text-gray-400" title="Este ítem no tiene costo cargado: no se puede calcular su utilidad">sin costo</span>
        ) : (
          <div className="leading-tight">
            <span className={`tabular-nums font-semibold ${util.utilidad < 0 ? 'text-red-600' : 'text-amber-800'}`}>
              {clp(Math.round(util.utilidad))}
            </span>
            {util.pctVenta !== null && (
              <span className={`block text-[10px] tabular-nums whitespace-nowrap ${util.utilidad < 0 ? 'text-red-500' : 'text-amber-600'}`}
                title={`Margen sobre la venta. Sobre el costo: ${pct((util.utilidad / util.costo) * 100)}`}>
                {pct(util.pctVenta)} s/venta
              </span>
            )}
          </div>
        )}
      </td>
      {/* Desc % */}
      <td className="px-2 py-3 text-center">
        {editing ? (
          <input type="number" min="0" max="100" step="0.5" value={descStr}
            onChange={(e) => setDescStr(e.target.value)}
            className="w-14 text-center border border-gray-200 rounded px-1 py-0.5 text-xs focus:outline-none focus:border-[#389fe0]" />
        ) : (
          <span className="tabular-nums">{desc > 0 ? `${desc}%` : '—'}</span>
        )}
      </td>
      {/* P. Unit s/IVA */}
      <td className="px-2 py-3 text-right tabular-nums font-medium text-gray-900">
        {editing ? (
          isFreeItem ? (
            <input type="text" inputMode="numeric"
              value={freeNeto > 0 ? new Intl.NumberFormat('es-CL').format(freeNeto) : ''}
              onChange={(e) => setFreeNeto(parseInt(e.target.value.replace(/\D/g, ''), 10) || 0)}
              className="w-28 text-right border border-gray-200 rounded px-1 py-0.5 text-xs focus:outline-none focus:border-[#389fe0]"
              placeholder="0" />
          ) : (
            <input type="text" inputMode="numeric"
              value={costo > 0 ? new Intl.NumberFormat('es-CL').format(costo) : ''}
              onChange={(e) => setCosto(parseInt(e.target.value.replace(/\D/g, ''), 10) || 0)}
              className="w-28 text-right border border-gray-200 rounded px-1 py-0.5 text-xs focus:outline-none focus:border-[#389fe0]"
              placeholder="0" />
          )
        ) : (
          clp(calc.neto)
        )}
      </td>
      {/* Total s/IVA = qty × p.unit s/IVA × (1 - desc%) */}
      <td className="px-2 py-3 text-right tabular-nums font-semibold text-gray-900">
        {clp(Math.round(calc.neto * qty * (1 - desc / 100)))}
      </td>
      {/* Acciones */}
      <td className="px-2 py-3 text-right">
        <div className="flex gap-2 justify-end">
          {editing ? (
            <>
              <button onClick={save} disabled={isPending}
                className="text-xs text-[#389fe0] hover:text-[#1d65c5] font-medium">
                Guardar
              </button>
              <button onClick={() => setEditing(false)}
                className="text-xs text-gray-400 hover:text-gray-600">
                ×
              </button>
            </>
          ) : (
            <>
              <button onClick={() => setEditing(true)}
                className="text-xs text-[#389fe0] hover:text-[#1d65c5] font-medium">
                Editar
              </button>
              <button onClick={remove} disabled={isPending}
                className="text-xs text-red-400 hover:text-red-600">
                Eliminar
              </button>
            </>
          )}
        </div>
      </td>
    </tr>
  );
}

// ─── Formulario para agregar ítem ─────────────────────────────────────────────

const QUICK_ITEMS = [
  'Mano de obra',
  'Despacho',
  'Materiales varios',
  'Ingeniería y proyecto',
  'Puesta en marcha',
  'Garantía extendida',
];

function AddItemSection({
  quoteId,
  products,
  nextOrder,
}: {
  quoteId: string;
  products: ProductOption[];
  nextOrder: number;
}) {
  const DEFAULT_MARGIN = 30;
  const [mode,       setMode]       = useState<'catalog' | 'free'>('catalog');
  const [search,     setSearch]     = useState('');
  const [costo,      setCosto]      = useState(0);
  const [margen,     setMargen]     = useState(DEFAULT_MARGIN);
  const [qtyStr,     setQtyStr]     = useState('1');
  const [descStr,    setDescStr]    = useState('0');
  const [editProduct,    setEditProduct]    = useState<FullProduct | null>(null);
  const [loadingEdit,    setLoadingEdit]    = useState(false);

  const qty  = Math.max(1, parseInt(qtyStr) || 1);
  const desc = parseFloat(descStr) || 0;

  async function openEditModal() {
    if (!productId) return;
    setLoadingEdit(true);
    const data = await getProductById(productId);
    setLoadingEdit(false);
    if (data) setEditProduct(data as FullProduct);
  }
  const [descTxt,    setDescTxt]    = useState('');
  const [productId,  setProductId]  = useState('');
  const [showList,   setShowList]   = useState(false);
  const [freePrice,  setFreePrice]  = useState(0);
  const [freeCosto,  setFreeCosto]  = useState(0);
  const [isPending,  start]         = useTransition();

  const filtered = products.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    p.sku.toLowerCase().includes(search.toLowerCase())
  ).slice(0, 10);

  const calc = calcItem(costo, margen, qty, desc);

  function switchMode(m: 'catalog' | 'free') {
    setMode(m);
    setSearch(''); setDescTxt(''); setProductId('');
    setCosto(0); setMargen(DEFAULT_MARGIN); setQtyStr('1'); setDescStr('0'); setFreePrice(0); setFreeCosto(0);
  }

  function selectProduct(p: ProductOption) {
    setDescTxt(p.name);
    setProductId(p.id);
    setCosto(p.costo_proveedor_clp);
    setMargen(p.margen_pct ?? DEFAULT_MARGIN);
    setSearch(p.name);
    setShowList(false);
  }

  function addItem() {
    if (!descTxt) return;
    const fd = new FormData();
    fd.set('product_id',       productId);
    fd.set('description',      descTxt);
    fd.set('quantity',         String(qty));
    fd.set('discount_percent', String(desc));
    fd.set('sort_order',       String(nextOrder));
    if (mode === 'free') {
      // freePrice es s/IVA → enviamos c/IVA para que la action divida por 1.19
      fd.set('unit_price_direct',   String(Math.round(freePrice * 1.19)));
      fd.set('costo_proveedor_clp', String(freeCosto));
      fd.set('margen_pct',          freeCosto > 0 && freePrice > 0 ? String(((freePrice - freeCosto) / freeCosto * 100).toFixed(2)) : '0');
    } else {
      fd.set('costo_proveedor_clp', String(costo));
      fd.set('margen_pct',          String(margen));
    }
    start(async () => {
      await upsertQuoteItem(quoteId, fd);
      setSearch(''); setDescTxt(''); setProductId('');
      setCosto(0); setMargen(DEFAULT_MARGIN); setQtyStr('1'); setDescStr('0'); setFreePrice(0); setFreeCosto(0);
    });
  }

  const netoUnit     = Math.round(costo * (1 + margen / 100));
  const totalSinIva  = Math.round(netoUnit * qty * (1 - desc / 100));

  const canAdd = mode === 'catalog' ? !!descTxt : (!!descTxt && freePrice > 0);

  return (
    <div className="flex flex-col gap-2.5">

      {/* Toggle de modo */}
      <div className="flex items-center gap-1.5">
        <span className="text-[10px] text-gray-400 uppercase tracking-wide mr-1">Agregar:</span>
        {(['catalog', 'free'] as const).map((m) => (
          <button key={m} onClick={() => switchMode(m)}
            className={`px-2.5 py-1 rounded-md text-[10px] font-medium transition-colors ${
              mode === m
                ? 'bg-[#389fe0] text-white'
                : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
            }`}>
            {m === 'catalog' ? 'Desde catálogo' : 'Ítem libre'}
          </button>
        ))}
      </div>

      <div className="flex items-end gap-2 flex-wrap">

        {mode === 'catalog' ? (
          <>
            {/* Buscador de producto */}
            <div className="relative flex-1 min-w-52">
              <span className="text-[10px] text-gray-400 mb-1 block">Producto</span>
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  placeholder="Buscar por nombre o SKU…"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setDescTxt(e.target.value); setShowList(true); setProductId(''); }}
                  onFocus={() => setShowList(true)}
                  onBlur={() => setTimeout(() => setShowList(false), 150)}
                  className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#389fe0]"
                />
                {productId && (
                  <button
                    type="button"
                    onClick={openEditModal}
                    disabled={loadingEdit}
                    className="shrink-0 w-7 h-7 flex items-center justify-center rounded-lg border border-gray-200 text-[10px] font-bold text-gray-500 hover:text-[#1d65c5] hover:border-[#389fe0] transition-colors disabled:opacity-40"
                    title="Editar este producto"
                  >
                    {loadingEdit ? '…' : 'e'}
                  </button>
                )}
              </div>
              {showList && filtered.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-[200] max-h-60 overflow-y-auto">
                  {filtered.map((p) => (
                    <button
                      key={p.id}
                      onMouseDown={() => selectProduct(p)}
                      className="w-full text-left px-3 py-2.5 text-xs hover:bg-blue-50 flex justify-between items-center border-b border-gray-50 last:border-0"
                    >
                      <span>
                        <span className="font-medium text-gray-900">{p.name}</span>
                        <span className="text-gray-400 ml-2 font-mono">{p.sku}</span>
                      </span>
                      <span className="text-gray-400 tabular-nums">{clp(p.costo_proveedor_clp)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Cantidad */}
            <div>
              <span className="text-[10px] text-gray-400 mb-1 block">Cant.</span>
              <input type="number" min="1" step="1" inputMode="numeric" value={qtyStr}
                onChange={(e) => setQtyStr(e.target.value.replace(/[^0-9]/g, ''))}
                className="w-14 text-center border border-gray-200 rounded-lg px-1 py-2 text-xs focus:outline-none focus:border-[#389fe0]" />
            </div>

            {/* Margen % — interno */}
            <div>
              <span className="text-[10px] text-amber-600 mb-1 block">Margen %</span>
              <input type="number" min="0" max="100" step="0.5" value={margen}
                onChange={(e) => setMargen(parseFloat(e.target.value) || 0)}
                className="w-16 text-center border border-amber-200 bg-amber-50/60 rounded-lg px-1 py-2 text-xs focus:outline-none focus:border-amber-400" />
            </div>

            {/* Desc % */}
            <div>
              <span className="text-[10px] text-gray-400 mb-1 block">Desc %</span>
              <input type="number" min="0" max="100" step="0.5" value={descStr}
                onChange={(e) => setDescStr(e.target.value)}
                className="w-14 text-center border border-gray-200 rounded-lg px-1 py-2 text-xs focus:outline-none focus:border-[#389fe0]" />
            </div>

            {/* P. Unit s/IVA — preview */}
            {netoUnit > 0 && (
              <div>
                <span className="text-[10px] text-gray-400 mb-1 block">P. Unit s/IVA</span>
                <div className="py-2 text-xs text-gray-700 tabular-nums font-semibold">{clp(netoUnit)}</div>
              </div>
            )}

            {/* Total s/IVA — preview */}
            {totalSinIva > 0 && (
              <div>
                <span className="text-[10px] text-gray-400 mb-1 block">Total s/IVA</span>
                <div className="py-2 text-xs text-[#1d65c5] tabular-nums font-bold">{clp(totalSinIva)}</div>
              </div>
            )}
          </>
        ) : (
          <>
            {/* Descripción libre con ítems rápidos */}
            <div className="w-full flex flex-col gap-1.5">
              <div className="flex flex-wrap gap-1">
                {QUICK_ITEMS.map((label) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setDescTxt(label)}
                    className={`px-2.5 py-1 rounded-md text-[10px] border transition-colors ${
                      descTxt === label
                        ? 'bg-[#389fe0]/10 border-[#389fe0]/40 text-[#1d65c5] font-semibold'
                        : 'border-gray-200 text-gray-500 hover:border-gray-300 hover:bg-gray-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                placeholder="O escribe una descripción personalizada…"
                value={descTxt}
                onChange={(e) => setDescTxt(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#389fe0]"
              />
            </div>

            {/* Cantidad */}
            <div>
              <span className="text-[10px] text-gray-400 mb-1 block">Cant.</span>
              <input type="number" min="1" step="1" inputMode="numeric" value={qtyStr}
                onChange={(e) => setQtyStr(e.target.value.replace(/[^0-9]/g, ''))}
                className="w-14 text-center border border-gray-200 rounded-lg px-1 py-2 text-xs focus:outline-none focus:border-[#389fe0]" />
            </div>

            {/* Costo proveedor s/IVA */}
            <div>
              <span className="text-[10px] text-amber-600 mb-1 block">Costo prov. s/IVA</span>
              <input type="text" inputMode="numeric"
                value={freeCosto > 0 ? new Intl.NumberFormat('es-CL').format(freeCosto) : ''}
                placeholder="0"
                onChange={(e) => setFreeCosto(parseInt(e.target.value.replace(/\D/g, ''), 10) || 0)}
                className="w-32 text-right border border-amber-200 bg-amber-50/60 rounded-lg px-2 py-2 text-xs focus:outline-none focus:border-amber-400" />
            </div>

            {/* P. Unit s/IVA */}
            <div>
              <span className="text-[10px] text-gray-400 mb-1 block">P. Unit s/IVA</span>
              <input type="text" inputMode="numeric"
                value={freePrice > 0 ? new Intl.NumberFormat('es-CL').format(freePrice) : ''}
                placeholder="0"
                onChange={(e) => setFreePrice(parseInt(e.target.value.replace(/\D/g, ''), 10) || 0)}
                className="w-32 text-right border border-gray-200 rounded-lg px-2 py-2 text-xs focus:outline-none focus:border-[#389fe0]" />
            </div>

            {/* Margen % calculado */}
            {freeCosto > 0 && freePrice > 0 && (
              <div>
                <span className="text-[10px] text-amber-600 mb-1 block">Margen %</span>
                <div className="py-2 text-xs text-amber-700 tabular-nums font-semibold">
                  {((freePrice - freeCosto) / freeCosto * 100).toFixed(1)}%
                </div>
              </div>
            )}

            {/* Desc % */}
            <div>
              <span className="text-[10px] text-gray-400 mb-1 block">Desc %</span>
              <input type="number" min="0" max="100" step="0.5" value={descStr}
                onChange={(e) => setDescStr(e.target.value)}
                className="w-14 text-center border border-gray-200 rounded-lg px-1 py-2 text-xs focus:outline-none focus:border-[#389fe0]" />
            </div>

            {/* Total s/IVA preview */}
            {freePrice > 0 && (
              <div>
                <span className="text-[10px] text-gray-400 mb-1 block">Total s/IVA</span>
                <div className="py-2 text-xs text-[#1d65c5] tabular-nums font-bold">
                  {clp(Math.round(freePrice * qty * (1 - desc / 100)))}
                </div>
              </div>
            )}
          </>
        )}

        {/* Botón agregar */}
        <button
          onClick={addItem}
          disabled={isPending || !canAdd}
          className="bg-[#389fe0] hover:bg-[#1d65c5] text-white px-4 py-2 rounded-lg text-xs font-semibold disabled:opacity-40 transition-colors whitespace-nowrap"
        >
          {isPending ? '…' : '+ Agregar ítem'}
        </button>

      </div>

      {/* Modal edición de producto */}
      {editProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm"
          onClick={() => setEditProduct(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-xl mx-4 max-h-[90vh] flex flex-col"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100 shrink-0">
              <div>
                <p className="text-sm font-semibold text-gray-900">{editProduct.name}</p>
                <p className="text-xs font-mono text-gray-400">{editProduct.sku}</p>
              </div>
              <button
                onClick={() => setEditProduct(null)}
                className="text-gray-400 hover:text-gray-600 text-xl leading-none"
              >
                ×
              </button>
            </div>
            <div className="overflow-y-auto p-5">
              <ProductEditForm
                product={editProduct}
                onSaved={() => setEditProduct(null)}
              />
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

// ─── Editor principal ─────────────────────────────────────────────────────────

export default function QuoteEditor({
  quote,
  products,
  installations,
  existingProjectId,
  comisionTarjetaPct = COMISION_TARJETA_PCT_DEFAULT,
}: {
  quote: Quote;
  products: ProductOption[];
  installations: InstallationOption[];
  existingProjectId?: string | null;
  comisionTarjetaPct?: number;
}) {
  const [isPending, start] = useTransition();
  const [projectError, setProjectError] = useState<string | null>(null);
  const [elegirPago, setElegirPago] = useState(false);
  const [showPanel, setShowPanel] = useState(true);
  const [condiciones, setCondiciones] = useState(quote.client_notes ?? '');
  const condicionesRef = useRef<HTMLTextAreaElement>(null);
  const formaPagoActual = FORMAS_PAGO.find((f) => condiciones.split('\n').includes(f)) ?? '';

  function elegirFormaPago(valor: string) {
    if (valor === 'otra') {
      condicionesRef.current?.focus();
      return;
    }
    // Se conserva lo escrito a mano; solo se cambia la forma de pago de la lista.
    const resto = condiciones.split('\n').filter((l) => !FORMAS_PAGO.includes(l));
    while (resto.length && !resto[0].trim()) resto.shift();
    setCondiciones([valor, ...resto].join('\n').trimEnd());
  }
  const items = quote.items ?? [];

  // ── Orden de los ítems: arrastrar y soltar ────────────────────────────────
  // El orden nuevo se ve al instante (optimista) mientras se guarda.
  const [itemsVista, setItemsVista] = useOptimistic(items);
  const [, startOrden] = useTransition();
  const [dragId,  setDragId]  = useState<string | null>(null);
  const [armadoId, setArmadoId] = useState<string | null>(null); // asa apretada
  const [drop, setDrop] = useState<{ id: string; pos: 'before' | 'after' } | null>(null);

  function terminarArrastre() { setDragId(null); setArmadoId(null); setDrop(null); }

  function soltar() {
    if (!dragId || !drop || dragId === drop.id) { terminarArrastre(); return; }
    const ids = itemsVista.map((i) => i.id).filter((id) => id !== dragId);
    let at = ids.indexOf(drop.id);
    if (drop.pos === 'after') at += 1;
    ids.splice(at, 0, dragId);
    terminarArrastre();
    const nuevo = ids.map((id) => itemsVista.find((i) => i.id === id)!);
    if (nuevo.every((it, k) => it.id === itemsVista[k].id)) return; // no cambió
    startOrden(async () => {
      setItemsVista(nuevo);
      await reorderQuoteItems(quote.id, ids);
    });
  }

  function dragProps(id: string) {
    return {
      draggable: armadoId === id,
      isDragging: dragId === id,
      dropLine: drop?.id === id && dragId && dragId !== id ? drop.pos : null,
      onHandleDown: () => setArmadoId(id),
      onDragStart: (e: React.DragEvent) => {
        setDragId(id);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', id);
      },
      onDragOver: (e: React.DragEvent) => {
        if (!dragId) return;
        e.preventDefault();
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const pos = e.clientY < r.top + r.height / 2 ? 'before' : 'after';
        if (drop?.id !== id || drop.pos !== pos) setDrop({ id, pos });
      },
      onDrop: (e: React.DragEvent) => { e.preventDefault(); soltar(); },
      onDragEnd: terminarArrastre,
    } as const;
  }

  // Totales calculados en tiempo real desde los ítems
  const { neto: subtotalNeto, iva, total } = totalesVenta(items);

  // Utilidad de la cotización (interno, no va al PDF). Solo suman los ítems
  // con costo: si se sumara la venta de un ítem sin costo, su precio entero
  // contaría como ganancia y el margen saldría inflado. Lo que falta se avisa.
  const utilItems   = items.map((i) => utilidadItem(i.unit_price_clp, i.costo_proveedor_clp, i.quantity, i.discount_percent));
  const conCosto    = utilItems.filter((u) => u.utilidad !== null);
  const ventaNeta   = conCosto.reduce((a, u) => a + u.venta, 0);
  const costoTotal  = conCosto.reduce((a, u) => a + u.costo, 0);
  const utilidadTot = ventaNeta - costoTotal;
  const sinCosto    = utilItems.length - conCosto.length;
  const ventaSinCosto = utilItems.filter((u) => u.utilidad === null).reduce((a, u) => a + u.venta, 0);
  const pctVentaTot = ventaNeta > 0 ? (utilidadTot / ventaNeta) * 100 : null;
  const pctCostoTot = costoTotal > 0 ? (utilidadTot / costoTotal) * 100 : null;

  const st = STATUS_MAP[quote.status] ?? { label: quote.status, color: 'bg-gray-100 text-gray-600' };

  function changeStatus(newStatus: QuoteStatus) {
    start(async () => { await updateQuoteStatus(quote.id, newStatus); });
  }

  return (
    <div className="p-6 max-w-screen-2xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <Link href="/admin/quotes" className="text-sm text-gray-400 hover:text-gray-600 mb-2 block">
            ← Cotizaciones
          </Link>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-gray-900 font-mono">{quote.quote_number}</h1>
            <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${st.color}`}>
              {st.label}
            </span>
          </div>
          <p className="text-sm text-gray-500 mt-1">{quote.client_name}</p>
        </div>
        <div className="flex gap-2">
          {st.next && (
            <button
              onClick={() => changeStatus(st.next!)}
              disabled={isPending}
              className="border border-[#389fe0] text-[#1d65c5] hover:bg-[#389fe0]/10 px-4 py-2 rounded-xl text-sm font-medium transition-colors disabled:opacity-50"
            >
              {st.nextLabel}
            </button>
          )}
          {quote.status === 'sent' && (
            <button
              onClick={() => changeStatus('rejected')}
              disabled={isPending}
              className="border border-red-200 text-red-500 hover:bg-red-50 px-4 py-2 rounded-xl text-sm font-medium transition-colors disabled:opacity-50"
            >
              Rechazada
            </button>
          )}
          {quote.status === 'accepted' && (
            existingProjectId ? (
              <Link
                href={`/admin/projects/${existingProjectId}`}
                className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-xl text-sm font-semibold transition-colors"
              >
                🏗️ Ver proyecto →
              </Link>
            ) : (
              <button
                onClick={() => { setProjectError(null); setElegirPago(v => !v); }}
                disabled={isPending}
                className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-xl text-sm font-semibold transition-colors disabled:opacity-50"
              >
                🏗️ Crear proyecto
              </button>
            )
          )}
          {quote.status === 'accepted' && !existingProjectId && elegirPago && (
            <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4"
              onClick={(e) => { if (e.target === e.currentTarget && !isPending) setElegirPago(false); }}>
            <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl p-5 flex flex-col gap-3">
              <p className="text-base font-semibold text-gray-900">Crear proyecto · ¿cómo pagará el cliente?</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {([
                  { v: 'contado' as const, titulo: '💵 Contado', detalle: 'Transferencia, efectivo o cheque', monto: total },
                  { v: 'tarjeta' as const, titulo: '💳 Tarjeta', detalle: `Incluye recargo Transbank ${comisionTarjetaPct.toFixed(2).replace('.', ',')}% + IVA`, monto: totalConTarjeta(total, comisionTarjetaPct) },
                ]).map(op => (
                  <button key={op.v} type="button" disabled={isPending}
                    onClick={() => start(async () => {
                      setProjectError(null);
                      const r = await createProjectFromQuote(quote.id, op.v);
                      if (r && 'error' in r && r.error) setProjectError(r.error);
                    })}
                    className="text-left bg-white border border-gray-200 hover:border-green-500 hover:ring-2 hover:ring-green-200 rounded-xl px-4 py-3 transition disabled:opacity-50">
                    <span className="block text-sm font-semibold text-gray-900">{op.titulo}</span>
                    <span className="block text-xs text-gray-500">{op.detalle}</span>
                    <span className="block text-base font-bold text-gray-900 tabular-nums mt-1">{clp(op.monto)}</span>
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-gray-500">Se puede cambiar después en los datos del proyecto.</p>
                <button type="button" onClick={() => setElegirPago(false)} disabled={isPending}
                  className="text-xs text-gray-500 hover:underline">Cancelar</button>
              </div>
              {isPending && <p className="text-xs text-gray-500">Creando proyecto…</p>}
              {projectError && <p className="text-xs text-red-600">{projectError}</p>}
            </div>
            </div>
          )}
          {projectError && (
            <span className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-1.5 max-w-sm">{projectError}</span>
          )}
          <button
            onClick={() => start(async () => {
              const r = await duplicateQuote(quote.id);
              if (r?.error) alert(r.error);
            })}
            disabled={isPending}
            title="Crea una cotización nueva con el mismo cliente e ítems, con fecha de hoy"
            className="border border-gray-300 text-gray-700 hover:bg-gray-50 px-4 py-2 rounded-xl text-sm font-medium transition-colors disabled:opacity-50"
          >
            Copiar cotización
          </button>
          <a
            href={`/api/admin/quotes/${quote.id}/pdf`}
            target="_blank"
            rel="noreferrer"
            className="bg-gray-900 hover:bg-gray-700 text-white px-4 py-2 rounded-xl text-sm font-semibold transition-colors"
          >
            Descargar PDF
          </a>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Columna principal: tabla de ítems */}
        <div className="flex-1 min-w-0 flex flex-col gap-4">
          {/* Tabla */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm">
            <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
              <p className="text-sm font-semibold text-gray-900">Ítems</p>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => window.open('/admin/products', 'catalogo', 'width=1280,height=800,resizable=yes,scrollbars=yes')}
                  className="text-xs text-[#389fe0] hover:text-[#1d65c5] hover:underline"
                >
                  Gestionar catálogo ↗
                </button>
                <div className="flex gap-2 text-[10px] text-gray-400">
                  <span className="bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded">interno</span>
                  <span>= no visible en PDF</span>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100 text-left">
                    <th className="pl-2 pr-0 py-2.5 w-6"></th>
                    <th className="px-3 py-2.5 text-gray-500 font-semibold uppercase tracking-wide">Producto</th>
                    <th className="px-2 py-2.5 text-gray-500 font-semibold uppercase tracking-wide text-center">Cant.</th>
                    <th className="px-2 py-2.5 text-amber-600 font-semibold uppercase tracking-wide text-center bg-amber-50/50">Utilidad</th>
                    <th className="px-2 py-2.5 text-gray-500 font-semibold uppercase tracking-wide text-center">Desc %</th>
                    <th className="px-2 py-2.5 text-gray-500 font-semibold uppercase tracking-wide text-right">P. Unit s/IVA</th>
                    <th className="px-2 py-2.5 text-gray-500 font-semibold uppercase tracking-wide text-right">Total s/IVA</th>
                    <th className="px-2 py-2.5"></th>
                  </tr>
                </thead>
                <tbody>
                  {itemsVista.map((item, i) => (
                    <ItemRow key={item.id} item={item} quoteId={quote.id} sortOrder={i}
                      isFirst={i === 0} isLast={i === itemsVista.length - 1}
                      drag={dragProps(item.id)} />
                  ))}
                </tbody>
              </table>
            </div>

            {/* Agregar ítem — fuera del overflow para que el dropdown no quede tapado */}
            <div className="px-4 py-3 border-t border-dashed border-[#389fe0]/20 bg-blue-50/10">
              <AddItemSection quoteId={quote.id} products={products} nextOrder={items.length} />
            </div>

            {/* Totales */}
            <div className="px-5 py-4 border-t border-gray-100 flex flex-col-reverse sm:flex-row sm:justify-between gap-4">
              {/* Utilidad — interno, no aparece en el PDF */}
              {items.length > 0 && conCosto.length === 0 ? (
                <div className="w-full sm:w-72 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-xs">
                  <p className="font-semibold text-amber-700 uppercase tracking-wide text-[11px] mb-1">
                    Utilidad <span className="font-normal normal-case text-amber-600">· interno, no sale en el PDF</span>
                  </p>
                  <p className="text-red-600">⚠ Ningún ítem tiene costo cargado: no se puede calcular. Cárgalo con Editar.</p>
                </div>
              ) : items.length > 0 ? (
                <div className="w-full sm:w-72 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 flex flex-col gap-1 text-xs">
                  <p className="font-semibold text-amber-700 uppercase tracking-wide text-[11px] mb-1">
                    Utilidad <span className="font-normal normal-case text-amber-600">· interno, no sale en el PDF</span>
                  </p>
                  <div className="flex justify-between text-gray-600">
                    <span>Venta neta</span>
                    <span className="tabular-nums">{clp(Math.round(ventaNeta))}</span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>Costo</span>
                    <span className="tabular-nums">− {clp(Math.round(costoTotal))}</span>
                  </div>
                  <div className={`flex justify-between font-bold text-sm border-t border-amber-200 pt-1.5 mt-0.5 ${utilidadTot < 0 ? 'text-red-600' : 'text-amber-900'}`}>
                    <span>Utilidad</span>
                    <span className="tabular-nums">{clp(Math.round(utilidadTot))}</span>
                  </div>
                  {pctVentaTot !== null && (
                    <div className="flex justify-between text-amber-800">
                      <span>Margen sobre la venta</span>
                      <span className="tabular-nums font-semibold">{pct(pctVentaTot)}</span>
                    </div>
                  )}
                  {pctCostoTot !== null && (
                    <div className="flex justify-between text-gray-400">
                      <span>Sobre el costo</span>
                      <span className="tabular-nums">{pct(pctCostoTot)}</span>
                    </div>
                  )}
                  {sinCosto > 0 && (
                    <p className="mt-1 text-[11px] text-red-600">
                      ⚠ Solo cuenta {conCosto.length} de {utilItems.length} ítems. Falta el costo de {sinCosto} ítem{sinCosto !== 1 ? 's' : ''} ({clp(Math.round(ventaSinCosto))} de venta), que no está en este cálculo. Cárgalo con Editar.
                    </p>
                  )}
                </div>
              ) : <div />}

              <div className="w-full sm:w-64 flex flex-col gap-1.5 text-sm self-start sm:self-auto">
                <div className="flex justify-between text-gray-600">
                  <span>Subtotal neto</span>
                  <span className="tabular-nums">{clp(Math.round(subtotalNeto))}</span>
                </div>
                <div className="flex justify-between text-gray-600">
                  <span>IVA 19%</span>
                  <span className="tabular-nums">{clp(iva)}</span>
                </div>
                <div className="flex justify-between font-bold text-gray-900 text-base border-t border-gray-200 pt-2 mt-1">
                  <span>Total con IVA</span>
                  <span className="tabular-nums">{clp(total)}</span>
                </div>
              </div>
            </div>

            {/* Condiciones comerciales y datos bancarios */}
            {(() => {
              const totalTarjeta = totalConTarjeta(total, comisionTarjetaPct);
              return (
                <div className="px-5 py-4 border-t border-gray-100 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs text-gray-600">
                  {/* Datos bancarios */}
                  <div>
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Datos bancarios para transferencia</p>
                    <div className="flex flex-col gap-1">
                      <p><span className="text-gray-400">Nombre cuenta:</span> Biznexus Group SPA</p>
                      <p><span className="text-gray-400">RUT:</span> 77.958.683-9</p>
                      <p><span className="text-gray-400">Banco:</span> Banco De Chile</p>
                      <p><span className="text-gray-400">Tipo:</span> Cuenta Corriente</p>
                      <p><span className="text-gray-400">N° cuenta:</span> 4020957900</p>
                      <p><span className="text-gray-400">Mail:</span> danilo.canessa@mercadoenergy.cl</p>
                    </div>
                  </div>

                  {/* Condiciones de pago */}
                  <div>
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Condiciones comerciales</p>
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-gray-400">Pago contado:</span>
                        <span className="font-semibold text-gray-900 tabular-nums">{clp(total)}</span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-gray-400">Pago con tarjeta:</span>
                        <span className="font-semibold text-gray-900 tabular-nums">{clp(totalTarjeta)}</span>
                      </div>

                      {quote.client_notes && (
                        <p className="whitespace-pre-wrap text-gray-600 mt-1 pt-1 border-t border-gray-100">
                          {quote.client_notes}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>

        {/* Columna lateral: datos de la cotización */}
        {!showPanel && (
          <div className="shrink-0 w-8">
            <button
              onClick={() => setShowPanel(true)}
              title="Mostrar datos de cotización"
              className="w-full bg-white border border-gray-100 rounded-2xl px-1 py-4 flex flex-col items-center gap-2 text-gray-400 hover:text-[#389fe0] hover:border-[#389fe0]/30 transition-colors"
            >
              <span className="text-base leading-none">‹</span>
              <span className="text-[9px] font-medium text-gray-400 tracking-wide"
                style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>
                Datos cotización
              </span>
            </button>
          </div>
        )}
        {showPanel && <div className="shrink-0 w-full lg:w-72 flex flex-col gap-4">
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
            <div className="flex items-center justify-between mb-4">
              <p className="text-sm font-semibold text-gray-900">Datos de la cotización</p>
              <button
                onClick={() => setShowPanel(false)}
                title="Ocultar panel"
                className="w-6 h-6 flex items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors text-base leading-none"
              >
                ›
              </button>
            </div>
            <form
              action={(fd) => { start(async () => { await updateQuoteHeader(quote.id, fd); }); }}
              className="flex flex-col gap-3"
            >
              <label className="block">
                <span className="text-xs text-gray-500 mb-1 block">Fecha</span>
                <input name="fecha_emision" type="date" required defaultValue={fechaEmisionISO(quote)}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#389fe0]" />
              </label>
              <label className="block">
                <span className="text-xs text-gray-500 mb-1 block">Cliente</span>
                <input name="client_name" type="text" required defaultValue={quote.client_name}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#389fe0]" />
              </label>
              <label className="block">
                <span className="text-xs text-gray-500 mb-1 block">RUT</span>
                <input name="client_rut" type="text" defaultValue={quote.client_rut ?? ''}
                  placeholder="76.123.456-7"
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#389fe0]" />
              </label>
              <label className="block">
                <span className="text-xs text-gray-500 mb-1 block">Atención a</span>
                <input name="client_atencion" type="text" defaultValue={quote.client_atencion ?? ''}
                  placeholder="Contacto en la empresa"
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#389fe0]" />
              </label>
              <label className="block">
                <span className="text-xs text-gray-500 mb-1 block">Email</span>
                <input name="client_email" type="email" defaultValue={quote.client_email}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#389fe0]" />
              </label>
              <label className="block">
                <span className="text-xs text-gray-500 mb-1 block">Teléfono</span>
                <input name="client_phone" type="tel" defaultValue={quote.client_phone ?? ''}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#389fe0]" />
              </label>
              <label className="block">
                <span className="text-xs text-gray-500 mb-1 block">Instalación <span className="text-red-500">*</span></span>
                {installations.length > 0 ? (
                  <select name="installation_id" required
                    defaultValue={quote.installation_id ?? (installations.length === 1 ? installations[0].id : '')}
                    className={`w-full border rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#389fe0] ${
                      quote.installation_id ? 'border-gray-200' : 'border-amber-300 bg-amber-50/40'}`}>
                    <option value="" disabled>— Selecciona la instalación —</option>
                    {installations.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.nombre_instalacion}{i.direccion ? ` — ${i.direccion}${i.comuna ? `, ${i.comuna}` : ''}` : ''}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
                    {quote.client_id ? (
                      <>El cliente no tiene instalaciones.{' '}
                        <Link href={`/admin/clients/${quote.client_id}`} className="font-semibold underline">Agregar instalación →</Link></>
                    ) : 'Convierte el lead a cliente para asignar la instalación.'}
                  </p>
                )}
                {installations.length > 0 && !quote.installation_id && (
                  <span className="text-[11px] text-amber-700 mt-1 block">Guarda para dejarla asignada (requerida para crear el proyecto).</span>
                )}
              </label>
              <label className="block">
                <span className="text-xs text-gray-500 mb-1 block">Validez (días)</span>
                <input name="validity_days" type="number" min="1" defaultValue={quote.validity_days}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#389fe0]" />
              </label>
              <label className="block">
                <span className="text-xs text-gray-500 mb-1 block">Notas internas</span>
                <textarea name="notes" rows={3} defaultValue={quote.notes ?? ''}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs resize-none focus:outline-none focus:border-[#389fe0]" />
              </label>
              <label className="block">
                <span className="text-xs text-gray-500 mb-1 block">Condiciones comerciales</span>
                <select
                  value={formaPagoActual}
                  onChange={(e) => elegirFormaPago(e.target.value)}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs mb-2 focus:outline-none focus:border-[#389fe0]"
                >
                  <option value="" disabled>Elegir forma de pago…</option>
                  {FORMAS_PAGO.map((f) => <option key={f} value={f}>{f}</option>)}
                  <option value="otra">Otra (escribir abajo)</option>
                </select>
                <textarea name="client_notes" rows={4} ref={condicionesRef}
                  value={condiciones} onChange={(e) => setCondiciones(e.target.value)}
                  placeholder="Ej: 50% al confirmar, saldo contra entrega. Garantía 12 meses…"
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs resize-none focus:outline-none focus:border-[#389fe0]" />
              </label>
              <button type="submit" disabled={isPending}
                className="w-full bg-[#389fe0] hover:bg-[#1d65c5] text-white rounded-xl py-2 text-sm font-semibold disabled:opacity-50 transition-colors">
                {isPending ? 'Guardando…' : 'Guardar datos'}
              </button>
            </form>
          </div>

          {/* Eliminar */}
          <button
            onClick={() => {
              if (!confirm('¿Eliminar esta cotización? No se puede deshacer.')) return;
              start(async () => { await deleteQuote(quote.id); });
            }}
            disabled={isPending}
            className="text-xs text-red-400 hover:text-red-600 text-center py-2 transition-colors disabled:opacity-40"
          >
            Eliminar cotización
          </button>
        </div>}
      </div>
    </div>
  );
}
