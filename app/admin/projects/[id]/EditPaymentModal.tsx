'use client';

import { useEffect, useState, useTransition } from 'react';
import { updateProjectPayment } from '../actions';
import type { ProjectPayment } from '@/lib/db/projects';

function clp(n: number) {
  return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(n);
}

// Ventana para editar un pago recibido. Si el pago tiene factura, muestra en
// vivo cómo queda la comisión de Transbank con el monto nuevo.
export default function EditPaymentModal({
  projectId,
  payment,
  metodoLabels,
  comisionTarjetaPct,
  onClose,
  onSaved,
}: {
  projectId: string;
  payment: ProjectPayment;
  metodoLabels: Record<string, string>;
  comisionTarjetaPct: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [monto, setMonto] = useState(String(payment.monto_clp));
  const [metodo, setMetodo] = useState(payment.metodo);
  const [error, setError] = useState<string | null>(null);
  const [isPending, start] = useTransition();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const esTarjeta = metodo === 'credito' || metodo === 'debito';
  const montoN = Math.round(parseFloat(monto) || 0);
  const totalFactura = payment.factura?.total_clp ?? 0;
  const comision = totalFactura - montoN;
  const tasaReal = totalFactura > 0 ? (comision / 1.19 / totalFactura) * 100 : 0;

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setError(null);
    start(async () => {
      const res = await updateProjectPayment(projectId, payment.id, fd);
      if (res?.error) { setError(res.error); return; }
      onSaved();
    });
  }

  const input = 'w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0] bg-white';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <form onSubmit={handleSubmit} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white rounded-2xl shadow-xl flex flex-col">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="text-base font-bold text-gray-900">Editar pago recibido</h2>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600 text-lg leading-none">×</button>
        </div>

        <div className="px-5 py-4 grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-gray-500 mb-1 block">
              {esTarjeta ? 'Monto depositado por Transbank (CLP)' : 'Monto recibido (CLP)'}
            </label>
            <input name="monto_clp" type="number" required value={monto}
              onChange={(e) => setMonto(e.target.value)} className={input} />
          </div>
          <div>
            <label className="text-xs text-gray-500 mb-1 block">Fecha</label>
            <input name="fecha" type="date" required defaultValue={payment.fecha} className={input} />
          </div>
          <div>
            <label className="text-xs text-gray-500 mb-1 block">Método</label>
            <select name="metodo" value={metodo} onChange={(e) => setMetodo(e.target.value)} className={input}>
              {Object.entries(metodoLabels).map(([val, label]) => (
                <option key={val} value={val}>{label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-gray-500 mb-1 block">Referencia</label>
            <input name="referencia" defaultValue={payment.referencia ?? ''} placeholder="Nº transferencia, cheque…" className={input} />
          </div>
          <div className="col-span-2">
            <label className="text-xs text-gray-500 mb-1 block">Notas</label>
            <input name="notas" defaultValue={payment.notas ?? ''} placeholder="Descripción adicional" className={input} />
          </div>

          {payment.factura && (
            <div className="col-span-2 text-xs bg-gray-50 rounded-xl border border-gray-100 px-4 py-3 flex flex-col gap-1 tabular-nums">
              <div className="flex justify-between">
                <span className="text-gray-500">Factura N° {payment.factura.folio}</span>
                <span className="text-gray-700">Total {clp(totalFactura)}</span>
              </div>
              {esTarjeta && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Comisión Transbank</span>
                  <span className={comision < 0 ? 'text-red-600 font-semibold' : 'text-amber-700 font-semibold'}>
                    {clp(comision)}
                    {comision >= 0 && totalFactura > 0 && (
                      <span className="font-normal text-gray-400">
                        {' '}· {tasaReal.toFixed(2).replace('.', ',')}% + IVA (config. {comisionTarjetaPct.toFixed(2).replace('.', ',')}%)
                      </span>
                    )}
                  </span>
                </div>
              )}
              <p className="text-gray-400">Para corregir la factura (N°, neto o PDF), usa “Quitar factura” y vuelve a adjuntarla.</p>
            </div>
          )}

          {error && <p className="col-span-2 text-xs text-red-600">{error}</p>}
        </div>

        <div className="px-5 py-4 border-t border-gray-100 flex gap-2 justify-end">
          <button type="button" onClick={onClose}
            className="border border-gray-200 text-gray-500 hover:bg-gray-50 px-4 py-2 rounded-xl text-sm transition-colors">
            Cancelar
          </button>
          <button type="submit" disabled={isPending}
            className="bg-[#389fe0] hover:bg-[#1d65c5] disabled:opacity-50 text-white px-4 py-2 rounded-xl text-sm font-semibold transition-colors">
            {isPending ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </div>
      </form>
    </div>
  );
}
