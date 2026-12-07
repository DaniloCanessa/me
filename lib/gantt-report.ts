// Datos de la carta Gantt para exportar (Excel y PDF). Solo servidor.
import { readFileSync } from 'fs';
import { join } from 'path';
import { getProject, getProjectStages } from '@/lib/db/projects';
import { getSupabaseAdmin } from '@/lib/supabase';
import { scheduleStages, subEstadoProyecto, finPlanificado, addDays, hoyChileISO } from '@/lib/gantt';

export async function cargarGantt(projectId: string) {
  const [project, stages] = await Promise.all([getProject(projectId), getProjectStages(projectId)]);
  if (!project) return { error: 'Proyecto no encontrado', status: 404 } as const;
  const direccion = await direccionInstalacion(project.installation_id, project.client_id);
  if (!project.fecha_inicio) return { error: 'El proyecto no tiene fecha de inicio', status: 400 } as const;

  const hoy = hoyChileISO();
  const sched = scheduleStages(stages, project.fecha_inicio, hoy);
  const { subEstado, avance, atrasoMax } = subEstadoProyecto(sched, {
    estadoProyecto: project.estado, fechaTermino: project.fecha_termino, hoy,
  });
  const finPlan = finPlanificado(sched);

  // Rango de días: desde el inicio (o una etapa con fecha manual anterior) hasta el término / fin de etapas
  const desde = [project.fecha_inicio, ...sched.map(s => s.inicio)].sort()[0];
  const hasta = [project.fecha_termino, finPlan].filter((x): x is string => !!x).sort().pop() ?? desde;
  const dias: string[] = [];
  for (let d = desde; d <= hasta && dias.length < 400; d = addDays(d, 1)) dias.push(d);

  return { project, direccion, sched, hoy, subEstado, avance, atrasoMax, finPlan, desde, hasta, dias } as const;
}

/**
 * Dirección de la instalación: la del proyecto; si el proyecto no tiene una
 * asignada y el cliente tiene UNA sola instalación, esa.
 */
export async function direccionInstalacion(installationId: string | null, clientId: string): Promise<string | null> {
  const db = getSupabaseAdmin();
  const q = db.from('installations').select('direccion, comuna, ciudad');
  const { data } = installationId
    ? await q.eq('id', installationId).limit(1)
    : await q.eq('client_id', clientId).limit(2);
  if (!data || data.length !== 1) return null;
  const i = data[0] as { direccion: string | null; comuna: string | null; ciudad: string | null };
  const partes = [i.direccion, i.comuna, i.ciudad && i.ciudad !== i.comuna ? i.ciudad : null]
    .map(x => x?.trim()).filter(Boolean);
  return partes.length ? partes.join(', ') : null;
}

// Logo liviano para documentos (520 px, ~8 KB) en vez del original (2600 px, ~70 KB)
let logoCache: Buffer | null = null;
export function logoPng(): Buffer {
  logoCache ??= readFileSync(join(process.cwd(), 'public/images/logotipo-doc.png'));
  return logoCache;
}

export function nombreArchivo(nombre: string) {
  return `Gantt ${nombre}`.normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\w\s.-]/g, '').trim().replace(/\s+/g, '_');
}
