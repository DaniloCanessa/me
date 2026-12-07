'use client';

import { useOptimistic, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { addProjectStage, updateProjectStage, deleteProjectStage, reorderProjectStages, loadStageTemplate, deleteAllProjectStages, saveStageWeights, setStageWeight } from '../stages-actions';
import { PLANTILLAS_GANTT } from '@/lib/gantt';
import type { ProjectStage } from '@/lib/db/projects';
import {
  scheduleStages, subEstadoProyecto, finPlanificado, resumenDesvios, pesosEfectivos, usaPesos, addDays, isBusinessDay, hoyChileISO,
  SUB_ESTADO_INFO, type ScheduledStage,
} from '@/lib/gantt';

const ANCHO_MIN = 120;
const ANCHO_MAX = 600;
const VENTANA_W = 400; // ancho de la ventana flotante de edición

const fmt = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('es-CL', { day: '2-digit', month: 'short' });
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const ESTADO_BAR: Record<ScheduledStage['estado'], { bar: string; fill: string; label: string; cls: string }> = {
  terminada: { bar: 'bg-green-200', fill: 'bg-green-500', label: 'Terminada', cls: 'text-green-700' },
  atrasada:  { bar: 'bg-red-200',   fill: 'bg-red-500',   label: 'Atrasada',  cls: 'text-red-600' },
  en_curso:  { bar: 'bg-blue-200',  fill: 'bg-[#389fe0]', label: 'En curso',  cls: 'text-[#1d65c5]' },
  pendiente: { bar: 'bg-gray-200',  fill: 'bg-gray-400',  label: 'Pendiente', cls: 'text-gray-500' },
};

const input = 'w-full rounded-lg border border-gray-200 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#389fe0] bg-white';

// Desvío real vs plan en días hábiles: "+3 d" (atraso), "−1 d" (adelanto), "a tiempo"
function DesvioBadge({ dias }: { dias: number | null }) {
  if (dias === null) return null;
  if (dias === 0) return <span className="text-[10px] font-semibold text-green-700 bg-green-50 rounded px-1">a tiempo</span>;
  return dias > 0
    ? <span className="text-[10px] font-semibold text-red-700 bg-red-50 rounded px-1" title="Días hábiles de atraso contra el plan">+{dias} d</span>
    : <span className="text-[10px] font-semibold text-green-700 bg-green-50 rounded px-1" title="Días hábiles antes de lo planificado">−{-dias} d</span>;
}

// Peso editable en la tabla: guarda al salir del campo o con Enter (Esc cancela)
function PesoInline({ valor, disabled, sinPeso, onGuardar }: {
  valor: number; disabled: boolean; sinPeso: boolean; onGuardar: (pct: number) => void;
}) {
  const [txt, setTxt] = useState(String(valor));
  function confirmar() {
    const v = Math.round(Number(txt.replace(',', '.')) * 10) / 10;
    if (!Number.isFinite(v) || v < 0 || v > 100) { setTxt(String(valor)); return; }
    if (Math.abs(v - valor) >= 0.05) onGuardar(v); else setTxt(String(valor));
  }
  return (
    <span className="inline-flex items-center gap-0.5">
      <input type="number" min={0} max={100} step={0.5} inputMode="decimal" value={txt} disabled={disabled}
        onChange={e => setTxt(e.target.value)} onBlur={confirmar}
        onKeyDown={e => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') { setTxt(String(valor)); (e.target as HTMLInputElement).blur(); }
        }}
        title="% del proyecto · al cambiarlo, las demás etapas se reajustan para sumar 100%"
        className={`w-14 rounded-lg border px-1.5 py-1 text-xs text-right tabular-nums bg-white focus:outline-none focus:ring-2 focus:ring-[#389fe0] ${
          sinPeso ? 'border-amber-300 text-amber-700' : 'border-gray-200 text-gray-700'}`} />
      <span className="text-[10px] text-gray-400">%</span>
    </span>
  );
}

// ─── Formulario de etapa (alta y edición) ─────────────────────────────────────

function StageFields({ stage, sugerencias, esPrimera, compacto = false, inicioAuto = null, finPlan = null, inicio = null, pesoActual = null }: {
  stage?: ProjectStage; sugerencias: string[]; esPrimera: boolean; compacto?: boolean; inicioAuto?: string | null;
  finPlan?: string | null; inicio?: string | null; pesoActual?: number | null;
}) {
  // El término real solo se pide cuando la etapa queda al 100%
  const [avance, setAvance] = useState(stage?.avance_pct ?? 0);
  return (
    <>
      <div className={compacto ? 'col-span-2' : 'col-span-2 sm:col-span-2'}>
        <label className="text-[11px] text-gray-500 mb-0.5 block">Etapa</label>
        <input name="nombre" required defaultValue={stage?.nombre ?? ''} placeholder="Ej: Instalación de paneles" className={input} />
      </div>
      <div>
        <label className="text-[11px] text-gray-500 mb-0.5 block">Responsable</label>
        <input name="responsable" list="gantt-responsables" defaultValue={stage?.responsable ?? ''} placeholder="DC"
          maxLength={8} className={input + ' uppercase'} />
        <datalist id="gantt-responsables">
          {sugerencias.map(s => <option key={s} value={s} />)}
        </datalist>
      </div>
      <div>
        <label className="text-[11px] text-gray-500 mb-0.5 block">Días hábiles</label>
        <input name="duracion_dias" type="number" min={1} max={365} required defaultValue={stage?.duracion_dias ?? 1} className={input} />
      </div>
      <div>
        <label className="text-[11px] text-gray-500 mb-0.5 block">Avance %</label>
        <input name="avance_pct" type="number" min={0} max={100} step={5} value={avance}
          onChange={e => setAvance(Number(e.target.value))} className={input} />
      </div>
      {pesoActual !== null && (
        <div>
          <label className="text-[11px] text-gray-500 mb-0.5 block" title="% del proyecto que representa la etapa; las demás se reajustan para sumar 100%">
            Peso %
          </label>
          <input type="hidden" name="peso_actual" value={pesoActual} />
          <input name="peso_pct" type="number" min={0} max={100} step={0.1} defaultValue={pesoActual} className={input} />
        </div>
      )}
      {finPlan && <input type="hidden" name="fin_plan" value={finPlan} />}
      {avance >= 100 && (
        <div className={compacto ? 'col-span-2' : ''}>
          <label className="text-[11px] text-gray-500 mb-0.5 block" title="Cuándo terminó de verdad: sirve para ver el desvío contra el plan">
            Término real
          </label>
          <input name="fin_real" type="date" required min={inicio ?? undefined}
            defaultValue={stage?.fin_real ?? finPlan ?? ''} className={input} />
          {finPlan && <span className="text-[10px] text-gray-400">plan {finPlan.slice(8, 10)}/{finPlan.slice(5, 7)}</span>}
        </div>
      )}
      <div className={compacto ? 'col-span-2' : 'col-span-2 sm:col-span-3'}>
        <label className="text-[11px] text-gray-500 mb-0.5 block">Notas</label>
        <input name="notas" defaultValue={stage?.notas ?? ''} placeholder="Opcional" className={input} />
      </div>
      <div>
        <label className="text-[11px] text-gray-500 mb-0.5 block" title="Vacío = parte automáticamente al terminar la anterior">
          Inicio fijo <span className="text-gray-400">(opcional)</span>
        </label>
        <div className="flex gap-1">
          <input name="inicio_manual" type="date" defaultValue={stage?.inicio_manual ?? ''} className={input} />
          {inicioAuto && (
            <span className="text-[10px] text-gray-400 self-center whitespace-nowrap" title="Inicio automático según el orden">
              auto {inicioAuto.slice(8, 10)}/{inicioAuto.slice(5, 7)}
            </span>
          )}
        </div>
      </div>
      <label className={`flex items-center gap-2 text-xs text-gray-600 self-end pb-2 ${esPrimera ? 'opacity-40' : ''}`}
        title="Parte el mismo día que la etapa anterior, en vez de esperar a que termine">
        <input type="checkbox" name="paralela" value="true" defaultChecked={stage?.paralela ?? false} disabled={esPrimera}
          className="rounded border-gray-300 text-[#389fe0] focus:ring-[#389fe0]" />
        En paralelo con la anterior
      </label>
    </>
  );
}

// ─── Componente ───────────────────────────────────────────────────────────────

export default function GanttTab({
  projectId,
  fechaInicio,
  fechaTermino,
  estadoProyecto,
  stages,
  sugerenciasResp,
}: {
  projectId: string;
  fechaInicio: string | null;
  fechaTermino: string | null;
  estadoProyecto: string;
  stages: ProjectStage[];
  sugerenciasResp: string[];
}) {
  const router = useRouter();
  const [vista, setVista] = useOptimistic(stages);
  const [isPending, start] = useTransition();
  const [editId, setEditId] = useState<string | null>(null);
  const [chartEditId, setChartEditId] = useState<string | null>(null); // etapa abierta desde el gráfico
  const [ventana, setVentana] = useState<{ x: number; y: number } | null>(null); // posición de la ventana flotante
  const [showAdd, setShowAdd] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Etapa que se está marcando al 100%: se pide la fecha real de término
  const [cerrando, setCerrando] = useState<{ id: string; fecha: string } | null>(null);
  // Panel de pesos del avance: % por etapa (texto para permitir decimales a medio escribir)
  const [pesosEdit, setPesosEdit] = useState<Record<string, string> | null>(null);
  // Ancho de la columna de etapas del gráfico (arrastrable; se recuerda en este navegador)
  // (la pestaña solo se monta en el cliente al abrirla, así que leer localStorage aquí no desincroniza el SSR)
  const [anchoCol, setAnchoCol] = useState(() => {
    try {
      const v = Number(typeof window !== 'undefined' ? localStorage.getItem('gantt.anchoCol') : 0);
      return v >= ANCHO_MIN && v <= ANCHO_MAX ? v : 224;
    } catch { return 224; }
  });
  const [redim, setRedim] = useState(false);
  function iniciarRedim(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    const x0 = e.clientX, w0 = anchoCol;
    let w = w0;
    setRedim(true);
    const mover = (ev: PointerEvent) => {
      w = Math.min(ANCHO_MAX, Math.max(ANCHO_MIN, w0 + ev.clientX - x0));
      setAnchoCol(w);
    };
    const soltar = () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
      setRedim(false);
      try { localStorage.setItem('gantt.anchoCol', String(w)); } catch { /* sin almacenamiento */ }
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
  }

  // Arrastrar y soltar (asa ⠿), igual que los ítems de la cotización
  const [dragId, setDragId] = useState<string | null>(null);
  const [armadoId, setArmadoId] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string; pos: 'before' | 'after' } | null>(null);

  const hoy = hoyChileISO();

  if (!fechaInicio) {
    return (
      <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center text-sm text-gray-500">
        Para armar la carta Gantt, primero define la <b>fecha de inicio</b> del proyecto en la pestaña Resumen.
      </div>
    );
  }

  const sched = scheduleStages(vista, fechaInicio, hoy);
  const { subEstado, atrasoMax, avance } = subEstadoProyecto(sched, { estadoProyecto, fechaTermino, hoy });
  const finPlan = finPlanificado(sched);
  const excede = !!(finPlan && fechaTermino && finPlan > fechaTermino);
  const desvios = resumenDesvios(sched);
  const conPesos = usaPesos(vista);
  const pesos = pesosEfectivos(vista);                       // fracción 0–1 por etapa (mismo orden que vista/sched)
  const sinPeso = conPesos ? vista.filter(x => x.peso_pct == null).length : 0;
  const fmtPct = (x: number) => (Math.round(x * 10) / 10).toString().replace('.', ',');

  // Abre el panel con los pesos actuales (o el reparto por días), sumando exactamente 100
  function abrirPesos() {
    const base = pesos.map(w => Math.round(w * 1000) / 10);
    const dif = Math.round((100 - base.reduce((a, b) => a + b, 0)) * 10) / 10;
    const iMax = base.indexOf(Math.max(...base));
    if (iMax >= 0) base[iMax] = Math.round((base[iMax] + dif) * 10) / 10;
    setPesosEdit(Object.fromEntries(vista.map((x, i) => [x.id, String(base[i])])));
    setError(null);
  }
  const sumaPesos = pesosEdit
    ? Math.round(vista.reduce((t, x) => t + (Number(String(pesosEdit[x.id] ?? '0').replace(',', '.')) || 0), 0) * 10) / 10
    : 0;
  // Cambia el peso de una etapa (las demás se reajustan en el servidor)
  function guardarPeso(stageId: string, pct: number) {
    setError(null);
    start(async () => {
      const r = await setStageWeight(projectId, stageId, pct);
      if (r?.error) setError(r.error);
      router.refresh();
    });
  }
  function guardarPesos(porDias = false) {
    setError(null);
    start(async () => {
      const r = await saveStageWeights(projectId, porDias ? null
        : vista.map(x => ({ id: x.id, peso: Number(String(pesosEdit?.[x.id] ?? '0').replace(',', '.')) || 0 })));
      if (r?.error) { setError(r.error); return; }
      setPesosEdit(null);
      router.refresh();
    });
  }
  const info = SUB_ESTADO_INFO[subEstado];

  // ── Orden ──
  function guardarOrden(ids: string[]) {
    const nuevo = ids.map(id => vista.find(s => s.id === id)!);
    if (nuevo.every((s, k) => s.id === vista[k].id)) return;
    start(async () => {
      setVista(nuevo);
      const r = await reorderProjectStages(projectId, ids);
      if (r?.error) setError(r.error);
      router.refresh();
    });
  }
  function terminarArrastre() { setDragId(null); setArmadoId(null); setDrop(null); }
  function soltar() {
    if (!dragId || !drop || dragId === drop.id) { terminarArrastre(); return; }
    const ids = vista.map(s => s.id).filter(id => id !== dragId);
    let at = ids.indexOf(drop.id);
    if (drop.pos === 'after') at += 1;
    ids.splice(at, 0, dragId);
    terminarArrastre();
    guardarOrden(ids);
  }
  function mover(idx: number, dir: -1 | 1) {
    const ids = vista.map(s => s.id);
    const to = idx + dir;
    if (to < 0 || to >= ids.length) return;
    [ids[idx], ids[to]] = [ids[to], ids[idx]];
    guardarOrden(ids);
  }

  // ── CRUD ──
  function submit(e: React.FormEvent<HTMLFormElement>, stageId: string | null) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setError(null);
    start(async () => {
      const r = stageId ? await updateProjectStage(projectId, stageId, fd) : await addProjectStage(projectId, fd);
      if (r?.error) { setError(r.error); return; }
      setEditId(null);
      setChartEditId(null);
      setShowAdd(false);
      router.refresh();
    });
  }
  function eliminar(s: ProjectStage) {
    if (!window.confirm(`¿Eliminar la etapa "${s.nombre}"? Las siguientes se corren hacia atrás.`)) return;
    setError(null);
    start(async () => {
      const r = await deleteProjectStage(projectId, s.id);
      if (r?.error) setError(r.error);
      router.refresh();
    });
  }
  // Inicio que tendría la etapa sin fecha manual (para mostrarlo como referencia)
  function inicioAutomatico(idx: number): string | null {
    if (!fechaInicio) return null;
    const sinManual = vista.map((x, k) => (k === idx ? { ...x, inicio_manual: null } : x));
    return scheduleStages(sinManual, fechaInicio, hoy)[idx]?.inicio ?? null;
  }
  function abrirDesdeGrafico(id: string, e: React.MouseEvent) {
    // Primera vez: la ventana aparece junto al clic; después se queda donde la dejaste
    if (!ventana) {
      const W = Math.min(VENTANA_W, window.innerWidth - 16);
      setVentana({
        x: Math.max(8, Math.min(e.clientX + 16, window.innerWidth - W - 8)),
        y: Math.max(8, Math.min(e.clientY + 16, window.innerHeight - 420)),
      });
    }
    setChartEditId(prev => (prev === id ? null : id));
    setEditId(null);
    setShowAdd(false);
    setError(null);
  }
  function arrastrarVentana(e: React.PointerEvent<HTMLDivElement>) {
    if (!ventana || (e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    const dx = e.clientX - ventana.x, dy = e.clientY - ventana.y;
    const mover = (ev: PointerEvent) => setVentana({
      x: Math.max(0, Math.min(ev.clientX - dx, window.innerWidth - 120)),
      y: Math.max(0, Math.min(ev.clientY - dy, window.innerHeight - 40)),
    });
    const soltar = () => { window.removeEventListener('pointermove', mover); window.removeEventListener('pointerup', soltar); };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
  }
  function avanceRapido(s: ScheduledStage<ProjectStage>, pct: number, finReal?: string) {
    // Al llegar al 100% primero se pregunta la fecha real (por defecto, la planificada)
    if (pct >= 100 && !finReal) { setCerrando({ id: s.id, fecha: s.fin_real ?? s.fin }); return; }
    setCerrando(null);
    const fd = new FormData();
    fd.set('nombre', s.nombre);
    fd.set('responsable', s.responsable ?? '');
    fd.set('duracion_dias', String(s.duracion_dias));
    fd.set('avance_pct', String(pct));
    fd.set('notas', s.notas ?? '');
    fd.set('paralela', String(s.paralela));
    fd.set('inicio_manual', s.inicio_manual ?? '');
    fd.set('fin_plan', s.fin);
    if (finReal) fd.set('fin_real', finReal);
    start(async () => {
      const r = await updateProjectStage(projectId, s.id, fd);
      if (r?.error) setError(r.error);
      router.refresh();
    });
  }

  function eliminarCarta() {
    if (!window.confirm(`¿Eliminar la carta Gantt completa (${vista.length} etapas)? No se puede deshacer.`)) return;
    setError(null);
    setChartEditId(null);
    setEditId(null);
    start(async () => {
      const r = await deleteAllProjectStages(projectId);
      if (r?.error) setError(r.error);
      router.refresh();
    });
  }
  function usarPlantilla(key: string) {
    setError(null);
    start(async () => {
      const r = await loadStageTemplate(projectId, key);
      if (r?.error) setError(r.error);
      router.refresh();
    });
  }

  // ── Rango del gráfico ──
  const desde = [fechaInicio, ...sched.map(x => x.inicio)].sort()[0];
  let hasta = [fechaTermino, finPlan, hoy > desde ? hoy : null].filter((x): x is string => !!x).sort().pop() ?? desde;
  hasta = addDays(hasta, 2);
  const dias: string[] = [];
  for (let d = desde; d <= hasta && dias.length < 400; d = addDays(d, 1)) dias.push(d);
  const W = 18; // px por día
  const idxDe = (iso: string) => Math.max(0, Math.min(dias.length - 1, dias.indexOf(iso) >= 0 ? dias.indexOf(iso) : (iso < desde ? 0 : dias.length - 1)));
  const meses: Array<{ label: string; n: number }> = [];
  for (const d of dias) {
    const label = `${MESES[Number(d.slice(5, 7)) - 1]} ${d.slice(2, 4)}`;
    if (meses.length && meses[meses.length - 1].label === label) meses[meses.length - 1].n++;
    else meses.push({ label, n: 1 });
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Cabecera: sub-estado y resumen */}
      <div className="bg-white rounded-2xl border border-gray-100 px-5 py-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${info.cls}`}>{info.dot} {info.label}</span>
        <span className="text-xs text-gray-500" title={conPesos ? 'Ponderado por los pesos definidos' : 'Ponderado por días hábiles (define pesos para ajustarlo)'}>
          Avance <b className="text-gray-800">{avance}%</b>
          <span className="text-gray-400"> · {conPesos ? 'por pesos' : 'por días'}</span>
        </span>
        {atrasoMax > 0 && <span className="text-xs text-red-600">Atraso máx. {atrasoMax} día{atrasoMax === 1 ? '' : 's'} hábil{atrasoMax === 1 ? '' : 'es'}</span>}
        <span className="text-xs text-gray-500">Inicio <b className="text-gray-800">{fmt(fechaInicio)}</b></span>
        <span className="text-xs text-gray-500">Término proyecto <b className="text-gray-800">{fechaTermino ? fmt(fechaTermino) : '—'}</b></span>
        {finPlan && (
          <span className={`text-xs ${excede ? 'text-red-600 font-semibold' : 'text-gray-500'}`}>
            Fin según etapas <b>{fmt(finPlan)}</b>{excede ? ' — se pasa de la fecha de término' : ''}
          </span>
        )}
        {desvios.medidas > 0 && (
          <span className={`text-xs ${desvios.total > 0 ? 'text-red-600' : 'text-green-700'}`}
            title="Suma del desvío real vs plan de las etapas terminadas">
            Desvío real {desvios.total > 0 ? `+${desvios.total}` : desvios.total === 0 ? '0' : `−${-desvios.total}`} días hábiles
            <span className="text-gray-400"> ({desvios.medidas} etapa{desvios.medidas === 1 ? '' : 's'} terminada{desvios.medidas === 1 ? '' : 's'})</span>
          </span>
        )}
        <div className="ml-auto flex gap-2">
          <a href={`/api/admin/projects/${projectId}/gantt/pdf`}
            className="text-xs font-semibold text-white bg-[#389fe0] hover:bg-[#1d65c5] px-3 py-2 rounded-xl transition-colors">
            ⬇ PDF
          </a>
          <a href={`/api/admin/projects/${projectId}/gantt`}
            className="text-xs font-semibold text-white bg-[#010101] hover:bg-[#1d65c5] px-3 py-2 rounded-xl transition-colors">
            ⬇ Excel
          </a>
        </div>
      </div>

      {error && <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-2">{error}</p>}

      {desvios.atrasadas.length > 0 && (
        <div className="bg-red-50/50 border border-red-100 rounded-2xl px-5 py-3">
          <p className="text-xs font-semibold text-red-700 mb-1.5">Dónde nos atrasamos (término real vs plan)</p>
          <ul className="flex flex-col gap-1">
            {desvios.atrasadas.map(s => (
              <li key={s.id} className="text-xs text-gray-700 flex flex-wrap items-center gap-2">
                <DesvioBadge dias={s.desvioDias} />
                <span className="font-medium">{s.nombre}</span>
                <span className="text-gray-400">plan {fmt(s.fin)} → real {fmt(s.finReal!)} · {s.duracion_dias} día{s.duracion_dias === 1 ? '' : 's'} planificado{s.duracion_dias === 1 ? '' : 's'}</span>
                {s.notas && <span className="text-gray-400 italic">“{s.notas}”</span>}
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-gray-400 mt-1.5">Anota la causa en las notas de la etapa para recordarla en los próximos proyectos.</p>
        </div>
      )}

      {/* Etapas */}
      <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
        <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Etapas del proyecto</p>
          <div className="flex items-center gap-4">
            {vista.length > 0 && (
              <button onClick={() => (pesosEdit ? setPesosEdit(null) : abrirPesos())} disabled={isPending}
                className="text-xs text-[#389fe0] hover:underline font-medium">⚖️ Pesos del avance</button>
            )}
            {vista.length > 0 && (
              <button onClick={eliminarCarta} disabled={isPending}
                className="text-xs text-red-400 hover:text-red-600 font-medium disabled:opacity-50">Eliminar carta Gantt</button>
            )}
            <button onClick={() => { setShowAdd(v => !v); setEditId(null); }}
              className="text-xs text-[#389fe0] hover:underline font-medium">+ Agregar etapa</button>
          </div>
        </div>

        {showAdd && (
          <form onSubmit={e => submit(e, null)} className="px-5 py-4 border-b border-gray-100 bg-blue-50/30 grid grid-cols-2 sm:grid-cols-6 gap-3">
            <StageFields sugerencias={sugerenciasResp} esPrimera={vista.length === 0} />
            <div className="col-span-2 sm:col-span-6 flex gap-2">
              <button type="submit" disabled={isPending}
                className="bg-[#389fe0] hover:bg-[#1d65c5] disabled:opacity-50 text-white px-4 py-2 rounded-xl text-sm font-semibold">
                {isPending ? 'Guardando…' : 'Agregar'}
              </button>
              <button type="button" onClick={() => setShowAdd(false)}
                className="border border-gray-200 text-gray-500 hover:bg-gray-50 px-4 py-2 rounded-xl text-sm">Cancelar</button>
            </div>
          </form>
        )}

        {pesosEdit && vista.length > 0 && (
          <div className="px-5 py-4 border-b border-gray-100 bg-amber-50/30 flex flex-col gap-3">
            <div>
              <p className="text-sm font-semibold text-gray-800">⚖️ Peso de cada etapa en el avance del proyecto</p>
              <p className="text-xs text-gray-500">
                Cuánto del proyecto representa cada etapa (deben sumar 100%). Ej.: si la planta está instalada y solo falta
                la declaración TE4, dale a TE4 un peso bajo (5%) y el avance quedará cerca del 95%.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1.5">
              {vista.map((x, i) => (
                <label key={x.id} className="flex items-center gap-2 text-xs text-gray-700">
                  <span className="text-gray-400 w-4 text-right">{i + 1}</span>
                  <span className="flex-1 truncate" title={x.nombre}>{x.nombre}</span>
                  <span className="text-[10px] text-gray-400">{x.duracion_dias} d</span>
                  <input type="number" min={0} max={100} step={0.5} inputMode="decimal"
                    value={pesosEdit[x.id] ?? ''} onChange={e => setPesosEdit(p => ({ ...(p ?? {}), [x.id]: e.target.value }))}
                    className="w-16 rounded-lg border border-gray-200 px-1.5 py-1 text-xs text-right tabular-nums bg-white focus:outline-none focus:ring-2 focus:ring-[#389fe0]" />
                  <span className="text-gray-400">%</span>
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className={`text-xs font-semibold ${Math.abs(sumaPesos - 100) <= 0.05 ? 'text-green-700' : 'text-red-600'}`}>
                Suma {fmtPct(sumaPesos)}%{Math.abs(sumaPesos - 100) <= 0.05 ? ' ✓' : ` — faltan ${fmtPct(100 - sumaPesos)}%`}
              </span>
              <button type="button" onClick={() => guardarPesos()} disabled={isPending || Math.abs(sumaPesos - 100) > 0.05}
                className="bg-[#389fe0] hover:bg-[#1d65c5] disabled:opacity-50 text-white px-4 py-2 rounded-xl text-sm font-semibold">
                {isPending ? 'Guardando…' : 'Guardar pesos'}
              </button>
              {conPesos && (
                <button type="button" onClick={() => guardarPesos(true)} disabled={isPending}
                  title="Borra los pesos y vuelve a ponderar el avance por días hábiles"
                  className="border border-gray-200 text-gray-600 hover:bg-gray-50 px-4 py-2 rounded-xl text-sm">Volver a ponderar por días</button>
              )}
              <button type="button" onClick={() => setPesosEdit(null)}
                className="text-xs text-gray-500 hover:underline">Cancelar</button>
            </div>
          </div>
        )}

        {sinPeso > 0 && !pesosEdit && (
          <p className="px-5 py-2 text-xs text-amber-700 bg-amber-50 border-b border-amber-100">
            {sinPeso} etapa{sinPeso === 1 ? '' : 's'} sin peso (cuenta{sinPeso === 1 ? '' : 'n'} 0% en el avance).{' '}
            <button type="button" onClick={abrirPesos} className="underline font-medium">Ajustar pesos</button>
          </p>
        )}

        {vista.length === 0 ? (
          <div className="px-5 py-8 flex flex-col items-center gap-4">
            <p className="text-sm text-gray-500">Parte desde una plantilla (después ajustas duraciones, responsables y orden) o agrega etapas con “+ Agregar etapa”.</p>
            <div className="grid gap-3 w-full max-w-md">
              {PLANTILLAS_GANTT.map(p => (
                <button key={p.key} type="button" disabled={isPending} onClick={() => usarPlantilla(p.key)}
                  className="text-left border border-gray-200 hover:border-[#389fe0] hover:bg-blue-50/40 disabled:opacity-50 rounded-xl px-4 py-3 transition-colors">
                  <p className="text-sm font-semibold text-gray-800">📋 {p.label} <span className="text-xs font-normal text-gray-400">· {p.etapas.length} etapas</span></p>
                  <p className="text-xs text-gray-500 mt-1">{p.descripcion}</p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto"><table className="w-full text-sm min-w-[760px]">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100 text-xs text-gray-500">
                <th className="w-8"></th>
                <th className="text-left px-2 py-2 font-medium">#</th>
                <th className="text-left px-3 py-2 font-medium">Etapa</th>
                <th className="text-center px-2 py-2 font-medium">Resp.</th>
                <th className="text-center px-2 py-2 font-medium">Días</th>
                <th className="text-center px-2 py-2 font-medium" title={conPesos ? '% del proyecto (pesos definidos)' : '% del proyecto según días hábiles'}>Peso</th>
                <th className="text-left px-2 py-2 font-medium">Inicio</th>
                <th className="text-left px-2 py-2 font-medium">Término plan</th>
                <th className="text-left px-2 py-2 font-medium">Término real</th>
                <th className="text-left px-2 py-2 font-medium">Avance</th>
                <th className="text-left px-2 py-2 font-medium">Estado</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {sched.map((s, idx) => {
                const st = ESTADO_BAR[s.estado];
                if (editId === s.id) {
                  return (
                    <tr key={s.id} className="border-b border-gray-100 bg-blue-50/30">
                      <td colSpan={12} className="px-5 py-4">
                        <form onSubmit={e => submit(e, s.id)} className="grid grid-cols-2 sm:grid-cols-6 gap-3">
                          <StageFields stage={s} sugerencias={sugerenciasResp} esPrimera={idx === 0} inicioAuto={inicioAutomatico(idx)}
                            finPlan={s.fin} inicio={s.inicio} pesoActual={Math.round(pesos[idx] * 1000) / 10} />
                          <div className="col-span-2 sm:col-span-6 flex gap-2">
                            <button type="submit" disabled={isPending}
                              className="bg-[#389fe0] hover:bg-[#1d65c5] disabled:opacity-50 text-white px-4 py-2 rounded-xl text-sm font-semibold">
                              {isPending ? 'Guardando…' : 'Guardar'}
                            </button>
                            <button type="button" onClick={() => setEditId(null)}
                              className="border border-gray-200 text-gray-500 hover:bg-gray-50 px-4 py-2 rounded-xl text-sm">Cancelar</button>
                          </div>
                        </form>
                      </td>
                    </tr>
                  );
                }
                const dropLine = drop?.id === s.id && dragId && dragId !== s.id ? drop.pos : null;
                return (
                  <tr key={s.id}
                    draggable={armadoId === s.id}
                    onDragStart={e => { setDragId(s.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.id); }}
                    onDragOver={e => {
                      if (!dragId) return;
                      e.preventDefault();
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      const pos = e.clientY < r.top + r.height / 2 ? 'before' : 'after';
                      if (drop?.id !== s.id || drop.pos !== pos) setDrop({ id: s.id, pos });
                    }}
                    onDrop={e => { e.preventDefault(); soltar(); }}
                    onDragEnd={terminarArrastre}
                    className={`border-b border-gray-50 ${dragId === s.id ? 'opacity-40' : ''} ${
                      dropLine === 'before' ? 'shadow-[inset_0_2px_0_#389fe0]' : dropLine === 'after' ? 'shadow-[inset_0_-2px_0_#389fe0]' : ''
                    }`}>
                    <td className="pl-2 py-2.5 align-middle">
                      <span onMouseDown={() => setArmadoId(s.id)} onMouseUp={terminarArrastre}
                        title="Arrastra para cambiar el orden"
                        className="hidden md:flex w-5 h-6 items-center justify-center rounded text-gray-300 hover:text-[#389fe0] hover:bg-blue-50 cursor-grab active:cursor-grabbing select-none">⠿</span>
                      <div className="flex md:hidden flex-col items-center">
                        <button type="button" onClick={() => mover(idx, -1)} disabled={idx === 0 || isPending}
                          className="w-5 h-5 text-[10px] text-gray-400 disabled:opacity-20">▲</button>
                        <button type="button" onClick={() => mover(idx, 1)} disabled={idx === sched.length - 1 || isPending}
                          className="w-5 h-5 text-[10px] text-gray-400 disabled:opacity-20">▼</button>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-xs text-gray-400">{idx + 1}</td>
                    <td className="px-3 py-2.5 text-gray-800">
                      {s.nombre}
                      {s.paralela && idx > 0 && <span className="ml-2 text-[10px] text-gray-400" title="Parte junto con la etapa anterior">∥ paralela</span>}
                      {s.notas && <span className="block text-[11px] text-gray-400">{s.notas}</span>}
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      {s.responsable
                        ? <span className="inline-flex min-w-7 h-7 px-1.5 items-center justify-center rounded-full bg-[#1d65c5] text-white text-[11px] font-bold">{s.responsable}</span>
                        : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-2 py-2.5 text-center text-gray-600 tabular-nums">{s.duracion_dias}</td>
                    <td className="px-2 py-2.5 text-center">
                      <PesoInline key={`${s.id}-${pesos[idx]}`} valor={Math.round(pesos[idx] * 1000) / 10}
                        disabled={isPending} sinPeso={conPesos && s.peso_pct == null}
                        onGuardar={pct => guardarPeso(s.id, pct)} />
                    </td>
                    <td className="px-2 py-2.5 text-xs text-gray-600 whitespace-nowrap">
                      {fmt(s.inicio)}{s.inicio_manual && <span className="ml-1" title="Fecha de inicio fijada a mano">📌</span>}
                    </td>
                    <td className="px-2 py-2.5 text-xs text-gray-600 whitespace-nowrap">{fmt(s.fin)}</td>
                    <td className="px-2 py-2.5 text-xs text-gray-600 whitespace-nowrap">
                      {cerrando?.id === s.id ? (
                        <span className="flex items-center gap-1">
                          <input type="date" value={cerrando.fecha} min={s.inicio} autoFocus
                            onChange={e => setCerrando({ id: s.id, fecha: e.target.value })}
                            title="Fecha real de término (por defecto la planificada)"
                            className="rounded-lg border border-[#389fe0] px-1.5 py-0.5 text-xs bg-white" />
                          <button type="button" disabled={isPending || !cerrando.fecha}
                            onClick={() => avanceRapido(s, 100, cerrando.fecha)}
                            className="text-[11px] font-semibold text-white bg-green-600 hover:bg-green-700 disabled:opacity-50 rounded-lg px-2 py-1">✓</button>
                          <button type="button" onClick={() => setCerrando(null)} title="Cancelar"
                            className="text-gray-400 hover:text-gray-700 px-1">×</button>
                        </span>
                      ) : s.finReal ? (
                        <span className="flex items-center gap-1.5">{fmt(s.finReal)} <DesvioBadge dias={s.desvioDias} /></span>
                      ) : s.avance_pct >= 100 ? (
                        <button type="button" onClick={() => setCerrando({ id: s.id, fecha: s.fin })}
                          className="text-[11px] text-[#389fe0] hover:underline">+ registrar</button>
                      ) : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-2 py-2.5">
                      <select value={cerrando?.id === s.id ? 100 : s.avance_pct} onChange={e => avanceRapido(s, Number(e.target.value))} disabled={isPending}
                        className="rounded-lg border border-gray-200 px-1.5 py-1 text-xs bg-white tabular-nums">
                        {Array.from(new Set([0, 10, 25, 50, 75, 90, 100, s.avance_pct])).sort((a, b) => a - b).map(v => (
                          <option key={v} value={v}>{v}%</option>
                        ))}
                      </select>
                    </td>
                    <td className={`px-2 py-2.5 text-xs font-medium whitespace-nowrap ${st.cls}`}>
                      {st.label}{s.atrasoDias > 0 ? ` (${s.atrasoDias} d)` : ''}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <button onClick={() => { setEditId(s.id); setShowAdd(false); }} className="text-xs text-[#389fe0] hover:underline mr-3">Editar</button>
                      <button onClick={() => eliminar(s)} className="text-xs text-red-400 hover:underline">Eliminar</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        )}
      </div>

      {/* Gráfico */}
      {sched.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
          <div className="px-5 py-3 border-b border-gray-100 flex flex-wrap items-center gap-4">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Carta Gantt</p>
            <div className="flex flex-wrap gap-3 text-[11px] text-gray-500">
              {(['terminada', 'en_curso', 'atrasada', 'pendiente'] as const).map(k => (
                <span key={k} className="flex items-center gap-1"><span className={`w-3 h-2 rounded-sm ${ESTADO_BAR[k].fill}`} />{ESTADO_BAR[k].label}</span>
              ))}
              <span className="flex items-center gap-1"><span className="w-3 h-2 rounded-sm bg-red-400/80" />Atraso real</span>
              <span className="flex items-center gap-1"><span className="w-0.5 h-3 bg-[#389fe0]" />Hoy</span>
              {fechaTermino && <span className="flex items-center gap-1"><span className="w-0.5 h-3 bg-red-500" />Término</span>}
            </div>
          </div>
          <div className="flex">
            {/* Columna fija de nombres */}
            <div className={`shrink-0 relative border-r border-gray-100 ${redim ? 'select-none' : ''}`} style={{ width: anchoCol }}>
              <div onPointerDown={iniciarRedim}
                onDoubleClick={() => { setAnchoCol(224); try { localStorage.removeItem('gantt.anchoCol'); } catch { /* */ } }}
                title="Arrastra para cambiar el ancho · doble clic para restablecer"
                className={`absolute top-0 -right-1.5 bottom-0 w-3 z-10 cursor-col-resize touch-none group`}>
                <div className={`mx-auto h-full w-0.5 transition-colors ${redim ? 'bg-[#389fe0]' : 'bg-transparent group-hover:bg-[#389fe0]/60'}`} />
              </div>
              <div className="h-[38px] border-b border-gray-100 bg-gray-50" />
              {sched.map((s, i) => (
                <div key={s.id} onClick={e => abrirDesdeGrafico(s.id, e)} title="Clic para editar"
                  className={`h-8 px-3 flex items-center gap-2 border-b border-gray-50 text-xs text-gray-700 cursor-pointer transition-colors ${
                    chartEditId === s.id ? 'bg-blue-50' : 'hover:bg-gray-50'}`}>
                  <span className="text-gray-400 w-4">{i + 1}</span>
                  <span className="truncate flex-1" title={s.nombre}>{s.nombre}</span>
                  {s.responsable && <span className="text-[10px] font-bold text-[#1d65c5]">{s.responsable}</span>}
                </div>
              ))}
            </div>
            {/* Línea de tiempo */}
            <div className="overflow-x-auto flex-1">
              <div className="relative" style={{ width: dias.length * W }}>
                {/* Meses */}
                <div className="flex h-[18px] bg-gray-50 text-[10px] text-gray-500 font-semibold">
                  {meses.map((m, i) => (
                    <div key={i} style={{ width: m.n * W }} className="border-r border-gray-200 px-1 truncate uppercase">{m.label}</div>
                  ))}
                </div>
                {/* Días */}
                <div className="flex h-5 bg-gray-50 border-b border-gray-100 text-[9px] text-gray-400">
                  {dias.map(d => (
                    <div key={d} style={{ width: W }} className={`text-center leading-5 ${isBusinessDay(d) ? '' : 'bg-gray-100'} ${d === hoy ? 'text-[#1d65c5] font-bold' : ''}`}>
                      {Number(d.slice(8, 10))}
                    </div>
                  ))}
                </div>
                {/* Filas */}
                {sched.map(s => {
                  const a = idxDe(s.inicio), b = idxDe(s.fin);
                  const st = ESTADO_BAR[s.estado];
                  const r = s.finReal ? idxDe(s.finReal) : null;   // término real
                  return (
                    <div key={s.id} onClick={e => abrirDesdeGrafico(s.id, e)}
                      className={`relative h-8 border-b border-gray-50 cursor-pointer ${chartEditId === s.id ? 'bg-blue-50/70' : 'hover:bg-gray-50/70'}`}>
                      <div className="absolute inset-0 flex">
                        {dias.map(d => <div key={d} style={{ width: W }} className={isBusinessDay(d) ? '' : 'bg-gray-50'} />)}
                      </div>
                      <div className={`absolute top-2 h-4 rounded ${st.bar} overflow-hidden ${chartEditId === s.id ? 'ring-2 ring-[#389fe0] ring-offset-1' : ''}`}
                        style={{ left: a * W + 1, width: (b - a + 1) * W - 2 }}
                        title={`${s.nombre}: ${fmt(s.inicio)} → ${fmt(s.fin)} · ${s.duracion_dias} días hábiles · ${s.avance_pct}%${s.finReal ? ` · real ${fmt(s.finReal)}` : ''}`}>
                        <div className={`h-full ${st.fill}`} style={{ width: r !== null && r < b ? `${((r - a + 1) / (b - a + 1)) * 100}%` : `${s.avance_pct}%` }} />
                      </div>
                      {r !== null && r > b && (
                        <div className="absolute top-2 h-4 rounded-r bg-red-400/80 pointer-events-none"
                          style={{ left: (b + 1) * W - 1, width: (r - b) * W - 1,
                            backgroundImage: 'repeating-linear-gradient(45deg, transparent 0 3px, rgba(255,255,255,.45) 3px 6px)' }}
                          title={`Atraso real: ${s.desvioDias} días hábiles`} />
                      )}
                    </div>
                  );
                })}
                {/* Hoy y término */}
                {hoy >= desde && hoy <= hasta && (
                  <div className="absolute top-[18px] bottom-0 w-0.5 bg-[#389fe0]/70 pointer-events-none" style={{ left: idxDe(hoy) * W + W / 2 }} />
                )}
                {fechaTermino && fechaTermino >= desde && fechaTermino <= hasta && (
                  <div className="absolute top-[18px] bottom-0 w-0.5 bg-red-500/70 pointer-events-none" style={{ left: (idxDe(fechaTermino) + 1) * W - 1 }} />
                )}
              </div>
            </div>
          </div>
          {(() => {
            const idx = sched.findIndex(x => x.id === chartEditId);
            if (idx < 0) return null;
            const s = sched[idx];
            return (
              <div className="fixed z-50 bg-white rounded-2xl border border-gray-200 shadow-2xl flex flex-col"
                style={{ left: ventana?.x ?? 16, top: ventana?.y ?? 16, width: `min(${VENTANA_W}px, calc(100vw - 16px))` }}>
                <div onPointerDown={arrastrarVentana}
                  className="px-4 py-2.5 border-b border-gray-100 bg-gray-50 rounded-t-2xl flex items-center gap-2 cursor-move select-none touch-none"
                  title="Arrastra para mover la ventana">
                  <span className="text-gray-300">⠿</span>
                  <p className="text-xs font-semibold text-gray-700 flex-1 truncate">Etapa {idx + 1} · {s.nombre}</p>
                  <button type="button" onClick={() => setChartEditId(null)} title="Cerrar"
                    className="text-gray-400 hover:text-gray-700 text-lg leading-none px-1">×</button>
                </div>
              <form key={`${s.id}-${s.nombre}-${s.duracion_dias}-${s.avance_pct}-${s.responsable}-${s.paralela}-${s.notas}-${s.fin_real}-${pesos[idx]}`} onSubmit={e => submit(e, s.id)}
                className="px-4 py-3 grid grid-cols-2 gap-3 max-h-[70vh] overflow-y-auto">
                <p className="col-span-2 text-xs text-gray-600">
                  {fmt(s.inicio)} → {fmt(s.fin)} · <span className={ESTADO_BAR[s.estado].cls}>{ESTADO_BAR[s.estado].label}</span>
                  {s.atrasoDias > 0 && <span className="text-red-600"> ({s.atrasoDias} días hábiles de atraso)</span>}
                  {s.finReal && <> · real {fmt(s.finReal)} <DesvioBadge dias={s.desvioDias} /></>}
                </p>
                <StageFields stage={s} sugerencias={sugerenciasResp} esPrimera={idx === 0} compacto inicioAuto={inicioAutomatico(idx)}
                  finPlan={s.fin} inicio={s.inicio} pesoActual={Math.round(pesos[idx] * 1000) / 10} />
                {error && <p className="col-span-2 text-xs text-red-600">{error}</p>}
                <div className="col-span-2 flex flex-wrap gap-2">
                  <button type="submit" disabled={isPending}
                    className="bg-[#389fe0] hover:bg-[#1d65c5] disabled:opacity-50 text-white px-4 py-2 rounded-xl text-sm font-semibold">
                    {isPending ? 'Guardando…' : 'Guardar'}
                  </button>
                  <button type="button" onClick={() => setChartEditId(null)}
                    className="border border-gray-200 text-gray-500 hover:bg-gray-50 px-4 py-2 rounded-xl text-sm">Cerrar</button>
                  <div className="ml-auto flex gap-1">
                    <button type="button" disabled={isPending || idx === 0} onClick={() => mover(idx, -1)} title="Subir"
                      className="border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-30 px-3 py-2 rounded-xl text-sm">▲</button>
                    <button type="button" disabled={isPending || idx === sched.length - 1} onClick={() => mover(idx, 1)} title="Bajar"
                      className="border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-30 px-3 py-2 rounded-xl text-sm">▼</button>
                    <button type="button" disabled={isPending} onClick={() => { setChartEditId(null); eliminar(s); }}
                      className="text-red-400 hover:text-red-600 px-3 py-2 text-sm">Eliminar</button>
                  </div>
                </div>
              </form>
              </div>
            );
          })()}
          <p className="px-5 py-2 text-[11px] text-gray-400 border-t border-gray-100">
            Clic en una etapa del gráfico para editarla en una ventana que puedes mover. Duraciones en días hábiles (lunes a viernes, sin descontar feriados). Las fechas se recalculan solas al cambiar el orden o la duración.
          </p>
        </div>
      )}
    </div>
  );
}
