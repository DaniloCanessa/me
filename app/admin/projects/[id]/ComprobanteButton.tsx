'use client';

import { useRef, useState, useTransition } from 'react';
import { attachPurchaseComprobante, removePurchaseComprobante } from '../actions';

// Comprobante de pago al proveedor en una fila de compra: si no hay, botón para
// subirlo (se sube al elegir el archivo); si hay, enlace para verlo y quitarlo.
export default function ComprobanteButton({
  projectId,
  purchaseId,
  url,
  onChange,
}: {
  projectId: string;
  purchaseId: string;
  url: string | null;
  onChange: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, start] = useTransition();

  function subir(file: File) {
    const fd = new FormData();
    fd.append('comprobante', file);
    setError(null);
    start(async () => {
      const res = await attachPurchaseComprobante(projectId, purchaseId, fd);
      if (res?.error) { setError(res.error); return; }
      onChange();
    });
  }

  function quitar() {
    if (!window.confirm('¿Quitar el comprobante de pago?')) return;
    setError(null);
    start(async () => {
      const res = await removePurchaseComprobante(projectId, purchaseId);
      if (res?.error) { setError(res.error); return; }
      onChange();
    });
  }

  if (isPending) return <span className="text-xs text-gray-400">Subiendo…</span>;

  return (
    <span className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
      {url ? (
        <>
          <a href={url} target="_blank" rel="noopener noreferrer"
            className="text-xs text-green-700 hover:underline" title="Ver comprobante de pago">🧾 Comprobante</a>
          <button onClick={quitar} className="text-xs text-gray-300 hover:text-red-500" title="Quitar comprobante">×</button>
        </>
      ) : (
        <button onClick={() => inputRef.current?.click()}
          className="text-xs text-[#389fe0] hover:underline" title="Adjuntar comprobante de pago (transferencia, etc.)">
          + Comprobante
        </button>
      )}
      <input ref={inputRef} type="file" accept="application/pdf,image/*" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) subir(f); }} />
      {error && <span className="text-xs text-red-600 ml-1">{error}</span>}
    </span>
  );
}
