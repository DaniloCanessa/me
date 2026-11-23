'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { setProjectInstallation } from '../actions';

export type InstallationInfo = {
  id: string;
  nombre_instalacion: string;
  direccion: string | null;
  comuna: string | null;
  ciudad: string | null;
  distribuidora: string | null;
  tarifa: string | null;
  tension_suministro: string | null;
  potencia_contratada_kw: number | null;
  amperaje_a: number | null;
  consumo_promedio_mensual_kwh: number | null;
  customer_type: string | null;
  notas: string | null;
};

// Datos de la instalación del proyecto (heredada de la cotización). Si falta
// o hay que cambiarla, se elige entre las instalaciones del cliente.
export default function InstallationCard({
  projectId,
  clientId,
  installationId,
  installations,
}: {
  projectId: string;
  clientId: string;
  installationId: string | null;
  installations: InstallationInfo[];
}) {
  const router = useRouter();
  const [cambiando, setCambiando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, start] = useTransition();
  const inst = installations.find(i => i.id === installationId) ?? null;

  function elegir(id: string) {
    if (!id) return;
    setError(null);
    start(async () => {
      const r = await setProjectInstallation(projectId, id);
      if (r?.error) { setError(r.error); return; }
      setCambiando(false);
      router.refresh();
    });
  }

  const num = (n: number | null, u: string) =>
    n === null || n === undefined ? null : `${new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 }).format(n)} ${u}`;
  const datos: [string, string | null][] = inst ? [
    ['Dirección', [inst.direccion, inst.comuna, inst.ciudad && inst.ciudad !== inst.comuna ? inst.ciudad : null].filter(Boolean).join(', ') || null],
    ['Distribuidora', inst.distribuidora],
    ['Tarifa', inst.tarifa],
    ['Tensión', inst.tension_suministro],
    ['Potencia contratada', num(inst.potencia_contratada_kw, 'kW')],
    ['Empalme', num(inst.amperaje_a, 'A')],
    ['Consumo promedio', num(inst.consumo_promedio_mensual_kwh, 'kWh/mes')],
    ['Tipo de cliente', inst.customer_type === 'business' ? 'Empresa' : inst.customer_type === 'natural' ? 'Persona natural' : null],
    ['Notas', inst.notas],
  ] : [];

  const selector = (
    <select defaultValue="" disabled={isPending} onChange={e => elegir(e.target.value)}
      className="rounded-xl border border-gray-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#389fe0]">
      <option value="" disabled>{isPending ? 'Guardando…' : '— Selecciona la instalación —'}</option>
      {installations.map(i => (
        <option key={i.id} value={i.id}>
          {i.nombre_instalacion}{i.direccion ? ` — ${i.direccion}${i.comuna ? `, ${i.comuna}` : ''}` : ''}
        </option>
      ))}
    </select>
  );

  return (
    <div className={`bg-white rounded-2xl border p-5 mb-4 ${inst ? 'border-gray-100' : 'border-amber-200'}`}>
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Instalación</p>
        {inst && <span className="text-sm font-semibold text-gray-800">{inst.nombre_instalacion}</span>}
        <div className="ml-auto flex items-center gap-3">
          {inst && installations.length > 1 && !cambiando && (
            <button type="button" onClick={() => setCambiando(true)} className="text-xs text-[#389fe0] hover:underline">Cambiar</button>
          )}
          <Link href={`/admin/clients/${clientId}`} className="text-xs text-gray-400 hover:text-[#389fe0]">Ficha del cliente →</Link>
        </div>
      </div>

      {(!inst || cambiando) && (
        installations.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 mb-2">
            {!inst && <p className="text-xs text-amber-700">El proyecto no tiene instalación asignada.</p>}
            {selector}
            {cambiando && (
              <button type="button" onClick={() => setCambiando(false)} className="text-xs text-gray-400 hover:text-gray-600">Cancelar</button>
            )}
          </div>
        ) : (
          <p className="text-xs text-amber-700">
            El cliente no tiene instalaciones registradas.{' '}
            <Link href={`/admin/clients/${clientId}`} className="font-semibold underline">Agregar en la ficha del cliente →</Link>
          </p>
        )
      )}
      {error && <p className="text-xs text-red-600 mb-2">{error}</p>}

      {inst && (
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-2">
          {datos.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className={k === 'Dirección' || k === 'Notas' ? 'sm:col-span-3' : ''}>
              <dt className="text-[11px] text-gray-400">{k}</dt>
              <dd className="text-sm text-gray-800">{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
