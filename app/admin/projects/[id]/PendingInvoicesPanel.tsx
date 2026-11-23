'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { attachInvoiceToPurchases } from '../actions';
import type { ProjectItem, ProjectPurchase } from '@/lib/db/projects';

function clp(n: number) {
  return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(n);
}
const netoDe = (p: ProjectPurchase) => (p.con_iva ? Math.round(p.monto_clp / 1.19) : p.monto_clp);
const fmtFecha = (iso: string) =>
  new Date(iso + 'T12:00:00').toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' });

// Compras tipo factura que aún no tienen factura (sin folio): se agrupan por
// grupo_id (una compra con varios ítems) y la factura se adjunta UNA vez.
export default function PendingInvoicesPanel({
  projectId,
  purchases,
  items,
  comprobanteUrls,
}: {
  projectId: string;
  purchases: ProjectPurchase[];
  items: ProjectItem[];
  comprobanteUrls: Record<string, string>;
}) {
  const router = useRouter();
  const pendientes = purchases.filter(p => p.tipo === 'factura' && !p.folio && !p.id.startsWith('temp-'));
  const [abierto, setAbierto] = useState<string | null>(null); // clave del grupo con el formulario abierto
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [neto, setNeto] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, start] = useTransition();

  if (!pendientes.length) return null;

  const nombreItem = (id: string | null) =>
    items.find(i => i.id === id)?.description ?? 'Sin ítem asignado';

  // Grupos: por grupo_id, o la línea sola
  const grupos = new Map<string, ProjectPurchase[]>();
  for (const p of pendientes) {
    const k = p.grupo_id ?? p.id;
    grupos.set(k, [...(grupos.get(k) ?? []), p]);
  }

  function abrir(k: string, lineas: ProjectPurchase[]) {
    if (abierto === k) { setAbierto(null); return; }
    setAbierto(k);
    setSel(new Set(lineas.map(l => l.id)));
    setNeto('');
    setError(null);
  }
  function toggle(id: string) {
    setSel(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  const netoSel = pendientes.filter(p => sel.has(p.id)).reduce((s, p) => s + netoDe(p), 0);
  const netoN = Math.round(parseFloat(neto.replace(/[^\d.-]/g, '')) || 0) || netoSel;
  const iva = Math.round(netoN * 0.19);
  const dif = netoN - netoSel;

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.set('ids', JSON.stringify([...sel]));
    fd.set('neto', String(netoN));
    setError(null);
    start(async () => {
      const r = await attachInvoiceToPurchases(projectId, fd);
      if (r?.error) { setError(r.error); return; }
      setAbierto(null);
      router.refresh();
    });
  }

  const input = 'w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0] bg-white';

  return (
    <div className="bg-white rounded-2xl border border-amber-200 overflow-hidden">
      <div className="px-5 py-3 border-b border-amber-100 bg-amber-50/50">
        <p className="text-xs font-semibold text-amber-800 uppercase tracking-wide">
          Compras sin factura ({grupos.size})
        </p>
        <p className="text-xs text-amber-700/80 mt-0.5">
          Pagadas y esperando la factura del proveedor. Una compra con varios ítems recibe la factura una sola vez.
        </p>
      </div>

      {[...grupos.entries()].map(([k, lineas]) => {
        const base = lineas[0];
        const netoG = lineas.reduce((s, p) => s + netoDe(p), 0);
        const compUrl = lineas.map(l => comprobanteUrls[l.id]).find(Boolean);
        return (
          <div key={k} className="border-b border-gray-100 last:border-0">
            <div className="px-5 py-3 flex flex-wrap items-start gap-3">
              <div className="flex-1 min-w-[220px]">
                <p className="text-sm font-semibold text-gray-800">
                  {base.proveedor ?? 'Proveedor sin nombre'}
                  <span className="ml-2 text-xs font-normal text-gray-400">{fmtFecha(base.fecha)}</span>
                  {lineas.length > 1 && (
                    <span className="ml-2 inline-block px-1.5 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-600">
                      🔗 {lineas.length} ítems · una compra
                    </span>
                  )}
                </p>
                <ul className="mt-1 text-xs text-gray-500">
                  {lineas.map(l => (
                    <li key={l.id}>· {nombreItem(l.project_item_id)} — {clp(netoDe(l))} neto</li>
                  ))}
                </ul>
              </div>
              <div className="text-right">
                <p className="text-sm font-semibold text-gray-800">{clp(netoG)} <span className="text-xs font-normal text-gray-400">neto</span></p>
                <p className="text-xs text-gray-400">{clp(netoG + Math.round(netoG * 0.19))} c/IVA</p>
              </div>
              <div className="flex items-center gap-3 self-center">
                {compUrl && (
                  <a href={compUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-gray-500 hover:text-[#389fe0]">🧾 Comprobante</a>
                )}
                <button type="button" onClick={() => abrir(k, lineas)}
                  className="text-xs font-semibold text-white bg-[#389fe0] hover:bg-[#1d65c5] px-3 py-1.5 rounded-xl">
                  {abierto === k ? 'Cerrar' : '+ Adjuntar factura'}
                </button>
              </div>
            </div>

            {abierto === k && (
              <form onSubmit={submit} className="px-5 py-4 bg-blue-50/30 border-t border-blue-100 flex flex-col gap-3">
                <div>
                  <p className="text-xs text-gray-500 mb-1">Compras que cubre esta factura</p>
                  <div className="flex flex-col gap-1">
                    {pendientes.map(p => (
                      <label key={p.id} className="flex items-center gap-2 text-xs text-gray-700">
                        <input type="checkbox" checked={sel.has(p.id)} onChange={() => toggle(p.id)} />
                        <span className="text-gray-400">{fmtFecha(p.fecha)}</span>
                        <span className="font-medium">{p.proveedor ?? '—'}</span>
                        <span>{nombreItem(p.project_item_id)}</span>
                        <span className="ml-auto font-mono">{clp(netoDe(p))}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">Proveedor</label>
                    <input name="proveedor" defaultValue={base.proveedor ?? ''} className={input} />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">RUT proveedor (opcional)</label>
                    <input name="rut" placeholder="76.123.456-7" className={input} />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">N° factura</label>
                    <input name="folio" required inputMode="numeric" placeholder="Folio" className={input} />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">Fecha factura</label>
                    <input name="fecha" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className={input} />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">Monto neto factura</label>
                    <input inputMode="numeric" value={neto} onChange={e => setNeto(e.target.value)}
                      placeholder={String(netoSel)} className={input} />
                  </div>
                  <div className="col-span-2">
                    <label className="text-xs text-gray-500 mb-1 block">PDF de la factura</label>
                    <input name="file" type="file" accept="application/pdf,image/*"
                      className="w-full text-xs text-gray-500 file:mr-2 file:rounded-lg file:border-0 file:bg-white file:px-2 file:py-1.5 file:text-xs file:text-[#1d65c5]" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">Notas</label>
                    <input name="notas" className={input} />
                  </div>
                </div>
                <p className="text-xs text-gray-600">
                  Neto <b>{clp(netoN)}</b> · IVA {clp(iva)} · Total <b>{clp(netoN + iva)}</b>
                  {sel.size > 0 && dif !== 0 && (
                    <span className={dif > 0 ? 'text-red-600' : 'text-amber-600'}>
                      {' '}— difiere en {clp(Math.abs(dif))} de lo registrado ({clp(netoSel)} neto)
                    </span>
                  )}
                </p>
                {error && <p className="text-xs text-red-600">{error}</p>}
                <div className="flex gap-2">
                  <button type="submit" disabled={isPending || sel.size === 0}
                    className="bg-[#389fe0] hover:bg-[#1d65c5] disabled:opacity-50 text-white px-4 py-2 rounded-xl text-sm font-semibold">
                    {isPending ? 'Guardando…' : `Guardar factura (${sel.size} ítem${sel.size === 1 ? '' : 's'})`}
                  </button>
                  <button type="button" onClick={() => setAbierto(null)}
                    className="border border-gray-200 text-gray-500 hover:bg-gray-50 px-4 py-2 rounded-xl text-sm">Cancelar</button>
                </div>
              </form>
            )}
          </div>
        );
      })}
    </div>
  );
}
