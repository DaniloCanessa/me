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
  fin_real?: string | null;      // fecha real de término (solo con avance 100%)
  peso_pct?: number | null;      // % del proyecto en el avance (null en todas = por días)
};

export type ScheduledStage<T extends StageInput = StageInput> = T & {
  inicio: string;        // YYYY-MM-DD
  fin: string;           // YYYY-MM-DD (inclusive) — planificado
  finReal: string | null;     // término real (terminada con fecha registrada)
  desvioDias: number | null;  // días hábiles reales vs plan: + atraso, − adelanto, 0 a tiempo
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
    const finReal = terminada && st.fin_real ? st.fin_real : null;
    const desvioDias = finReal === null ? null
      : finReal >= fin ? businessDaysAfter(fin, finReal) : -businessDaysAfter(finReal, fin);
    const atrasoDias = terminada ? 0 : businessDaysAfter(fin, hoy);
    const estado: ScheduledStage['estado'] = terminada ? 'terminada'
      : atrasoDias > 0 ? 'atrasada'
      : hoy >= inicio ? 'en_curso'
      : 'pendiente';
    out.push({ ...st, inicio, fin, finReal, desvioDias, atrasoDias, estado });
    prevInicio = inicio;
    // Las siguientes se encadenan desde el término REAL si la etapa ya terminó:
    // así el atraso queda en la etapa que lo causó y no en las que vienen después.
    const finCadena = finReal ?? fin;
    // Con etapas en paralelo, la siguiente espera a la que termine más tarde
    // (una etapa con fecha manual reinicia la cadena desde su propio término)
    const anterior = prevFin as string | null;
    prevFin = st.paralela && !st.inicio_manual && anterior !== null && anterior > finCadena ? anterior : finCadena;
  }
  return out;
}

/** Fecha en que terminan todas las etapas (real en las terminadas, plan en el resto). */
export function finPlanificado(sched: ScheduledStage[]): string | null {
  return sched.reduce<string | null>((m, s) => {
    const f = s.finReal ?? s.fin;
    return m === null || f > m ? f : m;
  }, null);
}

/** Desvío de las etapas terminadas con fecha real: total y las que se atrasaron. */
export function resumenDesvios(sched: ScheduledStage[]) {
  const medidas = sched.filter(s => s.desvioDias !== null);
  const atrasadas = medidas.filter(s => (s.desvioDias ?? 0) > 0)
    .sort((a, b) => (b.desvioDias ?? 0) - (a.desvioDias ?? 0));
  const total = medidas.reduce((t, s) => t + (s.desvioDias ?? 0), 0);
  return { medidas: medidas.length, atrasadas, total };
}

// ─── Pesos del avance ────────────────────────────────────────────────────────

/** ¿El proyecto usa pesos definidos a mano? (si no, se pondera por días hábiles) */
export function usaPesos(stages: Pick<StageInput, 'peso_pct'>[]): boolean {
  return stages.some(s => s.peso_pct != null);
}

/**
 * Fracción (0–1) del proyecto que representa cada etapa. Con pesos definidos se
 * normalizan (las etapas sin peso valen 0); sin pesos, se reparte por días hábiles.
 */
export function pesosEfectivos(stages: Pick<StageInput, 'peso_pct' | 'duracion_dias'>[]): number[] {
  const crudos = usaPesos(stages)
    ? stages.map(s => Math.max(0, Number(s.peso_pct ?? 0)))
    : stages.map(s => s.duracion_dias);
  const total = crudos.reduce((a, b) => a + b, 0);
  return crudos.map(x => (total > 0 ? x / total : 0));
}

/**
 * Cambia el peso de UNA etapa a `nuevoPct` y reajusta las demás en proporción a
 * su peso actual para que todo siga sumando 100% (sin pesos previos, parte del
 * reparto por días). Devuelve el peso (en %, 1 decimal) de todas las etapas.
 */
export function repartirPesos(
  stages: (Pick<StageInput, 'peso_pct' | 'duracion_dias'> & { id: string })[],
  id: string,
  nuevoPct: number,
): { id: string; peso: number }[] {
  const r1 = (x: number) => Math.round(x * 10) / 10;
  const actual = pesosEfectivos(stages).map(w => w * 100);
  const k = stages.findIndex(s => s.id === id);
  if (k < 0) return stages.map((s, i) => ({ id: s.id, peso: r1(actual[i]) }));
  const otros = stages.length - 1;
  const objetivo = otros === 0 ? 100 : Math.min(100, Math.max(0, nuevoPct));
  const resto = 100 - objetivo;
  const sumaOtros = actual.reduce((t, w, i) => (i === k ? t : t + w), 0);
  const pesos = stages.map((_, i) =>
    i === k ? r1(objetivo) : r1(sumaOtros > 0 ? (actual[i] * resto) / sumaOtros : resto / otros));
  // El redondeo se corrige en la otra etapa de mayor peso, para sumar exactamente 100
  const dif = r1(100 - pesos.reduce((a, b) => a + b, 0));
  if (dif !== 0 && otros > 0) {
    let j = -1;
    pesos.forEach((p, i) => { if (i !== k && (j < 0 || p > pesos[j])) j = i; });
    pesos[j] = r1(Math.max(0, pesos[j] + dif));
  }
  return stages.map((s, i) => ({ id: s.id, peso: pesos[i] }));
}

/** Avance del proyecto (0–100) ponderado por los pesos efectivos. */
export function avanceProyecto(stages: Pick<StageInput, 'peso_pct' | 'duracion_dias' | 'avance_pct'>[]): number {
  const w = pesosEfectivos(stages);
  return Math.round(stages.reduce((s, x, i) => s + w[i] * x.avance_pct, 0));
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
  const avance = avanceProyecto(sched);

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
// `paralela` = parte junto con la etapa anterior. `peso_pct` = % del avance (suman 100).

export type StageTemplate = {
  key: string;
  label: string;
  descripcion: string;
  etapas: { nombre: string; duracion_dias: number; peso_pct?: number; paralela?: boolean; responsable?: string; notas?: string }[];
};

export const PLANTILLAS_GANTT: StageTemplate[] = [
  {
    key: 'pfv',
    label: 'Planta fotovoltaica',
    descripcion: 'Solicitud de conexión, compras, montaje, baterías, puesta en marcha, entrega y TE4',
    etapas: [
      { nombre: 'Solicitud de conexión', duracion_dias: 2, peso_pct: 3, responsable: 'DC' },
      { nombre: 'Compra de estructura y materiales', duracion_dias: 2, peso_pct: 8, responsable: 'AA' },
      { nombre: 'Compra de paneles e inversores', duracion_dias: 2, peso_pct: 10, paralela: true, responsable: 'AA' },
      { nombre: 'Logística y recepción en obra', duracion_dias: 1, peso_pct: 4, responsable: 'AA' },
      { nombre: 'Preparación de terreno / cubierta', duracion_dias: 1, peso_pct: 4, paralela: true, responsable: 'AA' },
      { nombre: 'Montaje de estructura de soporte', duracion_dias: 1, peso_pct: 10, paralela: true, responsable: 'AA' },
      { nombre: 'Instalación de paneles fotovoltaicos', duracion_dias: 2, peso_pct: 15, paralela: true, responsable: 'AA' },
      { nombre: 'Cableado DC y canalizaciones', duracion_dias: 2, peso_pct: 10, paralela: true, responsable: 'AA' },
      { nombre: 'Instalación de inversores', duracion_dias: 1, peso_pct: 6, responsable: 'AA' },
      { nombre: 'Instalación de baterías', duracion_dias: 1, peso_pct: 5, responsable: 'AA' },
      { nombre: 'Tableros y protecciones AC/DC', duracion_dias: 1, peso_pct: 5, paralela: true, responsable: 'AA' },
      { nombre: 'Conexión a empalme y puesta a tierra', duracion_dias: 1, peso_pct: 5, paralela: true, responsable: 'AA' },
      { nombre: 'Pruebas y puesta en marcha', duracion_dias: 1, peso_pct: 5, responsable: 'AA' },
      { nombre: 'Capacitación y entrega al cliente', duracion_dias: 1, peso_pct: 2, paralela: true, responsable: 'AA' },
      { nombre: 'Declaración TE4 (SEC) y aviso a la distribuidora', duracion_dias: 60, peso_pct: 8, responsable: 'DC - AA', notas: 'Plazo depende de SEC / distribuidora' },
    ],
  },
];
