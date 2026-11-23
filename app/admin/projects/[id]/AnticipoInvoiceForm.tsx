'use client';

import { useState, useTransition } from 'react';
import { attachInvoiceToAnticipo } from '../actions';
import type { ProjectPurchase } from '@/lib/db/projects';

function clp(n: number) {
  return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(n);
}

// Factura de compra de un anticipo: se ingresa el NETO y se calculan IVA y
// total. Queda en Facturas → Compras y salda el anticipo en el proyecto.
export default function AnticipoInvoiceForm({
  projectId,
  anticipo,
  onDone,
  onCancel,
}: {
  projectId: string;
  anticipo: ProjectPurchase;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [neto, setNeto] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, start] = useTransition();

  const anticipoConIva = anticipo.con_iva ? anticipo.monto_clp : Math.round(anticipo.monto_clp * 1.19);
  const netoN = Math.round(parseFloat(neto.replace(/[^\d.-]/g, '')) || 0);
  const iva = Math.round(netoN * 0.19);
  const total = netoN + iva;
  const dif = total - anticipoConIva;

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setError(null);
    start(async () => {
      const res = await attachInvoiceToAnticipo(projectId, anticipo.id, fd);
      if (res?.error) { setError(res.error); return; }
      onDone();
    });
  }

  const input = 'w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0] bg-white';

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <p className="text-xs font-semibold text-gray-600">
        Factura del anticipo de {clp(anticipoConIva)} c/IVA{anticipo.proveedor ? ` · ${anticipo.proveedor}` : ''}
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div>
          <label className="text-xs text-gray-500 mb-1 block">Proveedor</label>
          <input name="proveedor" defaultValue={anticipo.proveedor ?? ''} className={input} />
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
          <label className="text-xs text-gray-500 mb-1 block">Monto neto (CLP)</label>
          <input name="neto" required inputMode="numeric" value={neto} onChange={(e) => setNeto(e.target.value)}
            placeholder={String(Math.round(anticipoConIva / 1.19))} className={input} />
        </div>
        <div className="col-span-2 sm:col-span-2">
          <label className="text-xs text-gray-500 mb-1 block">PDF de la factura</label>
          <input name="file" type="file" accept="application/pdf,image/*"
            className="w-full text-xs text-gray-500 file:mr-2 file:rounded-lg file:border-0 file:bg-white file:px-2 file:py-1.5 file:text-xs file:text-[#1d65c5]" />
        </div>
        <div>
          <label className="text-xs text-gray-500 mb-1 block">Notas</label>
          <input name="notas" placeholder="Opcional" className={input} />
        </div>
      </div>

      {netoN > 0 && (
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs bg-white rounded-xl border border-gray-100 px-4 py-2.5 tabular-nums">
          <span className="text-gray-500">Neto <span className="text-gray-800">{clp(netoN)}</span></span>
          <span className="text-gray-500">IVA 19% <span className="text-gray-800">{clp(iva)}</span></span>
          <span className="text-gray-500">Total <span className="font-semibold text-gray-900">{clp(total)}</span></span>
          {Math.abs(dif) > 1 && (
            <span className="text-amber-700">
              {dif > 0 ? `La factura supera el anticipo en ${clp(dif)}` : `La factura es ${clp(-dif)} menor que el anticipo`}
            </span>
          )}
        </div>
      )}

      {error && <p className="text-xs text-red-600">{error}</p>}

      <div className="flex gap-2">
        <button type="submit" disabled={isPending}
          className="bg-[#389fe0] hover:bg-[#1d65c5] disabled:opacity-50 text-white px-4 py-2 rounded-xl text-sm font-semibold transition-colors">
          {isPending ? 'Guardando…' : 'Guardar factura'}
        </button>
        <button type="button" onClick={onCancel}
          className="border border-gray-200 text-gray-500 hover:bg-gray-50 px-4 py-2 rounded-xl text-sm transition-colors">
          Cancelar
        </button>
      </div>
    </form>
  );
}
