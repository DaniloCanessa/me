'use client';

import { useState, useTransition } from 'react';
import { attachPaymentInvoice } from '../actions';
import type { ProjectPayment } from '@/lib/db/projects';

function clp(n: number) {
  return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(n);
}

const METODOS_TARJETA = new Set(['credito', 'debito']);

// Adjunta la factura de venta a un pago: se ingresa el NETO y el sistema
// calcula IVA, total y (si fue con tarjeta) la comisión de Transbank.
export default function PaymentInvoiceForm({
  projectId,
  payment,
  comisionTarjetaPct,
  onDone,
  onCancel,
}: {
  projectId: string;
  payment: ProjectPayment;
  comisionTarjetaPct: number;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [neto, setNeto] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, start] = useTransition();

  const esTarjeta = METODOS_TARJETA.has(payment.metodo);
  const netoN = Math.round(parseFloat(neto.replace(/[^\d.-]/g, '')) || 0);
  const iva = Math.round(netoN * 0.19);
  const total = netoN + iva;
  const comision = total - payment.monto_clp;
  // Tasa real en % neto sobre lo cobrado, comparable con la de /admin/config
  const tasaReal = total > 0 ? (comision / 1.19 / total) * 100 : 0;
  const difTasa = tasaReal - comisionTarjetaPct;

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setError(null);
    start(async () => {
      const res = await attachPaymentInvoice(projectId, payment.id, fd);
      if (res?.error) { setError(res.error); return; }
      onDone();
    });
  }

  const input = 'w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0] bg-white';

  return (
    <form onSubmit={handleSubmit} className="px-4 py-4 bg-blue-50/40 flex flex-col gap-3">
      <p className="text-xs font-semibold text-gray-600">
        Factura de venta del pago del {new Date(payment.fecha + 'T12:00:00').toLocaleDateString('es-CL')} · recibido {clp(payment.monto_clp)}
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div>
          <label className="text-xs text-gray-500 mb-1 block">N° factura</label>
          <input name="folio" required inputMode="numeric" className={input} placeholder="Folio" />
        </div>
        <div>
          <label className="text-xs text-gray-500 mb-1 block">Fecha de emisión</label>
          <input name="fecha_emision" type="date" required defaultValue={payment.fecha} className={input} />
        </div>
        <div>
          <label className="text-xs text-gray-500 mb-1 block">Monto neto (CLP)</label>
          <input name="neto_clp" required inputMode="numeric" value={neto}
            onChange={(e) => setNeto(e.target.value)} className={input} placeholder="0" />
        </div>
        <div>
          <label className="text-xs text-gray-500 mb-1 block">PDF de la factura</label>
          <input name="file" type="file" accept="application/pdf,image/*"
            className="w-full text-xs text-gray-500 file:mr-2 file:rounded-lg file:border-0 file:bg-white file:px-2 file:py-1.5 file:text-xs file:text-[#1d65c5]" />
        </div>
      </div>

      {netoN > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-1 text-xs bg-white rounded-xl border border-gray-100 px-4 py-3 tabular-nums">
          <span className="text-gray-400">Neto</span><span className="text-right text-gray-700">{clp(netoN)}</span>
          <span className="text-gray-400">IVA 19%</span><span className="text-right text-gray-700">{clp(iva)}</span>
          <span className="text-gray-400 font-semibold">Total factura</span><span className="text-right font-semibold text-gray-900">{clp(total)}</span>
          {esTarjeta ? (
            <>
              <span className="text-gray-400">Comisión Transbank</span>
              <span className={`text-right font-semibold ${comision < 0 ? 'text-red-600' : 'text-amber-700'}`}>
                {clp(comision)}
              </span>
              {comision >= 0 && total > 0 && (
                <span className="col-span-2 sm:col-span-4 text-gray-500 mt-1">
                  Tasa real {tasaReal.toFixed(2).replace('.', ',')}% + IVA
                  {' '}· en configuración {comisionTarjetaPct.toFixed(2).replace('.', ',')}% + IVA
                  {Math.abs(difTasa) >= 0.05 && (
                    <span className={difTasa > 0 ? ' text-red-600' : ' text-green-700'}>
                      {' '}({difTasa > 0 ? 'cobró más' : 'cobró menos'} que lo configurado)
                    </span>
                  )}
                </span>
              )}
              {comision < 0 && (
                <span className="col-span-2 sm:col-span-4 text-red-600 mt-1">
                  El total de la factura es menor que lo depositado: revisa el neto.
                </span>
              )}
            </>
          ) : (
            Math.abs(comision) > 1 && (
              <span className="col-span-2 sm:col-span-4 text-amber-700 mt-1">
                Ojo: el total de la factura difiere de lo recibido en {clp(Math.abs(comision))}.
              </span>
            )
          )}
        </div>
      )}

      {error && <p className="text-xs text-red-600">{error}</p>}

      <div className="flex gap-2">
        <button type="submit" disabled={isPending || (esTarjeta && comision < 0)}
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
