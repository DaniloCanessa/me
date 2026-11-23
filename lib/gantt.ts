// Carta Gantt del proyecto: calendario hábil (lun–vie), programación de etapas
// encadenadas y sub-estado del proyecto. Funciones puras (cliente y servidor).
// Las fechas se manejan como 'YYYY-MM-DD' en UTC para no correr días por zona horaria.

export type StageInput = {
  id: string;
  nombre: string;
  responsable: string | null;
  duracion_dias: number;
  paralela: boolean;
  avance_pct: number;
  notas?: string | null;
  inicio_manual?: string | null; // fecha de inicio fijada a mano (si no, automática)
};

export type ScheduledStage<T extends StageInput = StageInput> = T & {
  inicio: string;        // YYYY-MM-DD
  fin: string;           // YYYY-MM-DD (inclusive)
  atrasoDias: number;    // días hábiles de atraso (0 si a tiempo o terminada)
  estado: 'terminada' | 'atrasada' | 'en_curso' | 'pendiente';
};

export type SubEstado = 'sin_planificar' | 'a_tiempo' | 'en_riesgo' | 'atrasado' | 'muy_atrasado' | 'terminado';

export const SUB_ESTADO_INFO: Record<SubEstado, { label: string; dot: string; cls: string }> = {
  sin_planificar: { label: 'Sin planificar', dot: '⚪', cls: 'bg-gray-100 text-gray-500' },
  a_tiempo:       { label: 'A tiempo',       dot: '🟢', cls: 'bg-green-100 text-green-700' },
  en_riesgo:      { label: 'En riesgo',      dot: '🟡', cls: 'bg-yellow-100 text-yellow-800' },
  atrasado:       { label: 'Atrasado',       dot: '🟠', cls: 'bg-orange-100 text-orange-700' },
  muy_atrasado:   { label: 'Muy atrasado',   dot: '🔴', cls: 'bg-red-100 text-red-700' },
  terminado:      { label: 'Terminado',      dot: '✅', cls: 'bg-green-100 text-green-700' },
};

// ─── Calendario ──────────────────────────────────────────────────────────────

const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const toISO = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(iso: string, n: number): string {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toISO(d);
}

export function isBusinessDay(iso: string): boolean {
  const w = toDate(iso).getUTCDay();
  return w !== 0 && w !== 6;
}

/** El mismo día si es hábil; si no, el lunes siguiente. */
export function toBusinessDay(iso: string): string {
  let d = iso;
  while (!isBusinessDay(d)) d = addDays(d, 1);
  return d;
}

export function nextBusinessDay(iso: string): string {
  return toBusinessDay(addDays(iso, 1));
}

/** Fecha de término de una tarea de `n` días hábiles que parte en `start` (inclusive). */
export function endAfterBusinessDays(start: string, n: number): string {
  let d = toBusinessDay(start);
  for (let i = 1; i < Math.max(1, n); i++) d = nextBusinessDay(d);
  return d;
}

/** Días hábiles en (desde, hasta] — p. ej. atraso de `hasta` respecto de `desde`. */
export function businessDaysAfter(desde: string, hasta: string): number {
  if (hasta <= desde) return 0;
  let n = 0;
  for (let d = addDays(desde, 1); d <= hasta; d = addDays(d, 1)) if (isBusinessDay(d)) n++;
  return n;
}

export function hoyChileISO(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

// ─── Programación ────────────────────────────────────────────────────────────

/**
 * Calcula inicio/fin de cada etapa en el orden dado. La primera parte en la
 * fecha de inicio del proyecto; las siguientes, el día hábil después de que
 * termina la anterior; una etapa `paralela` parte junto con la anterior.
 * Si la etapa tiene `inicio_manual`, parte ese día (hábil) y las siguientes se
 * encadenan desde ella.
 */
export function scheduleStages<T extends StageInput>(stages: T[], projectStart: string, hoy = hoyChileISO()): ScheduledStage<T>[] {
  const out: ScheduledStage<T>[] = [];
  let prevInicio = toBusinessDay(projectStart);
  let prevFin: string | null = null;
  for (const st of stages) {
    const inicio: string = st.inicio_manual
      ? toBusinessDay(st.inicio_manual)
      : prevFin === null
        ? toBusinessDay(projectStart)
        : st.paralela ? prevInicio : nextBusinessDay(prevFin);
    const fin = endAfterBusinessDays(inicio, st.duracion_dias);
    const terminada = st.avance_pct >= 100;
    const atrasoDias = terminada ? 0 : businessDaysAfter(fin, hoy);
    const estado: ScheduledStage['estado'] = terminada ? 'terminada'
      : atrasoDias > 0 ? 'atrasada'
      : hoy >= inicio ? 'en_curso'
      : 'pendiente';
    out.push({ ...st, inicio, fin, atrasoDias, estado });
    prevInicio = inicio;
    // Con etapas en paralelo, la siguiente espera a la que termine más tarde
    // (una etapa con fecha manual reinicia la cadena desde su propio término)
    const anterior = prevFin as string | null;
    prevFin = st.paralela && !st.inicio_manual && anterior !== null && anterior > fin ? anterior : fin;
  }
  return out;
}

/** Fecha en que terminan todas las etapas. */
export function finPlanificado(sched: ScheduledStage[]): string | null {
  return sched.reduce<string | null>((m, s) => (m === null || s.fin > m ? s.fin : m), null);
}

// ─── Sub-estado ──────────────────────────────────────────────────────────────

/**
 * Por los días hábiles de atraso de la etapa más atrasada sin terminar:
 * 0 → a tiempo · 1–3 → en riesgo · 4–10 → atrasado · >10 → muy atrasado.
 * Si ya pasó la fecha de término del proyecto y queda algo pendiente → muy atrasado.
 */
export function subEstadoProyecto(
  sched: ScheduledStage[],
  opts: { estadoProyecto: string; fechaTermino: string | null; hoy?: string },
): { subEstado: SubEstado; atrasoMax: number; avance: number } {
  const hoy = opts.hoy ?? hoyChileISO();
  const totalDias = sched.reduce((s, x) => s + x.duracion_dias, 0);
  const avance = totalDias > 0
    ? Math.round(sched.reduce((s, x) => s + x.duracion_dias * x.avance_pct, 0) / totalDias)
    : 0;

  if (opts.estadoProyecto === 'completado') return { subEstado: 'terminado', atrasoMax: 0, avance: sched.length ? avance : 100 };
  if (!sched.length) return { subEstado: 'sin_planificar', atrasoMax: 0, avance: 0 };

  const atrasoMax = Math.max(0, ...sched.map(s => s.atrasoDias));
  const pendientes = sched.some(s => s.avance_pct < 100);
  if (!pendientes) return { subEstado: 'terminado', atrasoMax: 0, avance };

  const vencido = !!opts.fechaTermino && hoy > opts.fechaTermino;
  const subEstado: SubEstado = vencido || atrasoMax > 10 ? 'muy_atrasado'
    : atrasoMax >= 4 ? 'atrasado'
    : atrasoMax >= 1 ? 'en_riesgo'
    : 'a_tiempo';
  return { subEstado, atrasoMax, avance };
}

/** Iniciales sugeridas a partir de un nombre ("Danilo Canessa" → "DC"). */
export function iniciales(nombre: string): string {
  return nombre.trim().split(/\s+/).map(p => p[0]?.toUpperCase() ?? '').join('').slice(0, 4);
}

// ─── Plantillas de etapas ────────────────────────────────────────────────────
// "Planta fotovoltaica": la carta armada para COT-2026-122 (nov 2026).
// `paralela` = parte junto con la etapa anterior.

export type StageTemplate = {
  key: string;
  label: string;
  descripcion: string;
  etapas: { nombre: string; duracion_dias: number; paralela?: boolean; responsable?: string; notas?: string }[];
};

export const PLANTILLAS_GANTT: StageTemplate[] = [
  {
    key: 'pfv',
    label: 'Planta fotovoltaica',
    descripcion: 'Solicitud de conexión, compras, montaje, baterías, puesta en marcha, entrega y TE4',
    etapas: [
      { nombre: 'Solicitud de conexión', duracion_dias: 2, responsable: 'DC' },
      { nombre: 'Compra de estructura y materiales', duracion_dias: 2, responsable: 'AA' },
      { nombre: 'Compra de paneles e inversores', duracion_dias: 2, paralela: true, responsable: 'AA' },
      { nombre: 'Logística y recepción en obra', duracion_dias: 1, responsable: 'AA' },
      { nombre: 'Preparación de terreno / cubierta', duracion_dias: 1, paralela: true, responsable: 'AA' },
      { nombre: 'Montaje de estructura de soporte', duracion_dias: 1, paralela: true, responsable: 'AA' },
      { nombre: 'Instalación de paneles fotovoltaicos', duracion_dias: 2, paralela: true, responsable: 'AA' },
      { nombre: 'Cableado DC y canalizaciones', duracion_dias: 2, paralela: true, responsable: 'AA' },
      { nombre: 'Instalación de inversores', duracion_dias: 1, responsable: 'AA' },
      { nombre: 'Instalación de baterías', duracion_dias: 1, responsable: 'AA' },
      { nombre: 'Tableros y protecciones AC/DC', duracion_dias: 1, paralela: true, responsable: 'AA' },
      { nombre: 'Conexión a empalme y puesta a tierra', duracion_dias: 1, paralela: true, responsable: 'AA' },
      { nombre: 'Pruebas y puesta en marcha', duracion_dias: 1, responsable: 'AA' },
      { nombre: 'Capacitación y entrega al cliente', duracion_dias: 1, paralela: true, responsable: 'AA' },
      { nombre: 'Declaración TE4 (SEC) y aviso a la distribuidora', duracion_dias: 60, responsable: 'DC - AA', notas: 'Plazo depende de SEC / distribuidora' },
    ],
  },
];
