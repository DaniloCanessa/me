'use server';

import { getSupabaseAdmin } from '@/lib/supabase';
import { revalidatePath } from 'next/cache';

// Etapas del proyecto (Carta Gantt). Las fechas se calculan en lib/gantt.ts.

function datos(formData: FormData) {
  const nombre = String(formData.get('nombre') ?? '').trim();
  const responsable = String(formData.get('responsable') ?? '').trim().toUpperCase().slice(0, 8) || null;
  const duracion = Math.round(Number(formData.get('duracion_dias')) || 0);
  const avance = Math.round(Number(formData.get('avance_pct')) || 0);
  const notas = String(formData.get('notas') ?? '').trim() || null;
  const paralela = formData.get('paralela') === 'true' || formData.get('paralela') === 'on';
  const inicioRaw = String(formData.get('inicio_manual') ?? '').trim();
  const inicio_manual = /^\d{4}-\d{2}-\d{2}$/.test(inicioRaw) ? inicioRaw : null;
  // Término real: solo al 100%. Si no viene, se usa el término planificado.
  const avancePct = Math.min(100, Math.max(0, avance));
  const esFecha = (v: FormDataEntryValue | null) => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '').trim());
  const fin_real = avancePct < 100 ? null
    : esFecha(formData.get('fin_real')) ? String(formData.get('fin_real')).trim()
    : esFecha(formData.get('fin_plan')) ? String(formData.get('fin_plan')).trim()
    : null;
  if (!nombre) return { error: 'Ponle un nombre a la etapa' } as const;
  if (duracion < 1 || duracion > 365) return { error: 'La duración va de 1 a 365 días hábiles' } as const;
  return {
    ok: {
      nombre, responsable, notas, paralela, inicio_manual, fin_real,
      duracion_dias: duracion,
      avance_pct: avancePct,
    },
  } as const;
}

export async function addProjectStage(projectId: string, formData: FormData) {
  const d = datos(formData);
  if ('error' in d) return { error: d.error };
  const db = getSupabaseAdmin();
  const { data: ult } = await db.from('project_stages').select('sort_order')
    .eq('project_id', projectId).order('sort_order', { ascending: false }).limit(1).maybeSingle();
  const { error } = await db.from('project_stages').insert({
    project_id: projectId, ...d.ok, sort_order: (ult?.sort_order ?? -1) + 1,
  });
  if (error) return { error: error.message };
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

export async function updateProjectStage(projectId: string, stageId: string, formData: FormData) {
  const d = datos(formData);
  if ('error' in d) return { error: d.error };
  const db = getSupabaseAdmin();
  const { error } = await db.from('project_stages')
    .update({ ...d.ok, updated_at: new Date().toISOString() })
    .eq('id', stageId).eq('project_id', projectId);
  if (error) return { error: error.message };
  // Peso desde el formulario: solo si cambió respecto del que tenía (peso_actual)
  const peso = Number(String(formData.get('peso_pct') ?? '').replace(',', '.'));
  const pesoActual = Number(String(formData.get('peso_actual') ?? '').replace(',', '.'));
  if (String(formData.get('peso_pct') ?? '').trim() !== '' && Number.isFinite(peso)
      && !(Number.isFinite(pesoActual) && Math.abs(peso - pesoActual) < 0.05)) {
    const r = await setStageWeight(projectId, stageId, peso);
    if (r?.error) return { error: r.error };
  }
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

export async function deleteProjectStage(projectId: string, stageId: string) {
  const db = getSupabaseAdmin();
  const { error } = await db.from('project_stages').delete().eq('id', stageId).eq('project_id', projectId);
  if (error) return { error: error.message };
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

// Reescribe sort_order 0..n según el orden recibido (arrastrar y soltar).
export async function reorderProjectStages(projectId: string, orderedIds: string[]) {
  const db = getSupabaseAdmin();
  const { data: rows, error } = await db.from('project_stages')
    .select('id, sort_order').eq('project_id', projectId);
  if (error) return { error: error.message };
  const actuales = new Map((rows ?? []).map(r => [r.id as string, r.sort_order as number]));
  const ids = orderedIds.filter(id => actuales.has(id));
  for (const id of actuales.keys()) if (!ids.includes(id)) ids.push(id);
  const results = await Promise.all(ids
    .map((id, idx) => ({ id, idx }))
    .filter(({ id, idx }) => actuales.get(id) !== idx)
    .map(({ id, idx }) => db.from('project_stages').update({ sort_order: idx }).eq('id', id)));
  const fail = results.find(r => r.error);
  if (fail?.error) return { error: fail.error.message };
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

// Carga una plantilla de etapas (solo si el proyecto aún no tiene etapas).
export async function loadStageTemplate(projectId: string, key: string) {
  const { PLANTILLAS_GANTT } = await import('@/lib/gantt');
  const plantilla = PLANTILLAS_GANTT.find(p => p.key === key);
  if (!plantilla) return { error: 'Plantilla no encontrada' };
  const db = getSupabaseAdmin();
  const { count } = await db.from('project_stages')
    .select('id', { count: 'exact', head: true }).eq('project_id', projectId);
  if ((count ?? 0) > 0) return { error: 'El proyecto ya tiene etapas' };
  const { error } = await db.from('project_stages').insert(plantilla.etapas.map((e, i) => ({
    project_id: projectId,
    nombre: e.nombre,
    duracion_dias: e.duracion_dias,
    paralela: !!e.paralela && i > 0,
    responsable: e.responsable ?? null,
    notas: e.notas ?? null,
    peso_pct: e.peso_pct ?? null,
    avance_pct: 0,
    sort_order: i,
  })));
  if (error) return { error: error.message };
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

// Guarda los pesos de avance (% del proyecto) de todas las etapas.
// `pesos` null = volver a ponderar por días hábiles (borra los pesos).
export async function saveStageWeights(projectId: string, pesos: { id: string; peso: number }[] | null) {
  const db = getSupabaseAdmin();
  if (pesos === null) {
    const { error } = await db.from('project_stages').update({ peso_pct: null }).eq('project_id', projectId);
    if (error) return { error: error.message };
    revalidatePath(`/admin/projects/${projectId}`);
    return { ok: true };
  }
  if (pesos.some(p => !Number.isFinite(p.peso) || p.peso < 0 || p.peso > 100)) return { error: 'Cada peso va de 0 a 100%' };
  const suma = pesos.reduce((s, p) => s + p.peso, 0);
  if (Math.abs(suma - 100) > 0.05) return { error: `Los pesos deben sumar 100% (suman ${suma.toFixed(1)}%)` };
  const results = await Promise.all(pesos.map(p =>
    db.from('project_stages').update({ peso_pct: Math.round(p.peso * 10) / 10 }).eq('id', p.id).eq('project_id', projectId)));
  const fail = results.find(r => r.error);
  if (fail?.error) return { error: fail.error.message };
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

// Cambia el peso de una etapa; las demás se reajustan en proporción (suman 100%).
export async function setStageWeight(projectId: string, stageId: string, pct: number) {
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { error: 'El peso va de 0 a 100%' };
  const { repartirPesos } = await import('@/lib/gantt');
  const db = getSupabaseAdmin();
  const { data: rows, error } = await db.from('project_stages')
    .select('id, peso_pct, duracion_dias').eq('project_id', projectId)
    .order('sort_order', { ascending: true }).order('created_at', { ascending: true });
  if (error) return { error: error.message };
  const nuevos = repartirPesos((rows ?? []) as { id: string; peso_pct: number | null; duracion_dias: number }[], stageId, pct);
  return saveStageWeights(projectId, nuevos);
}

// Elimina la carta Gantt completa (todas las etapas del proyecto).
export async function deleteAllProjectStages(projectId: string) {
  const db = getSupabaseAdmin();
  const { error } = await db.from('project_stages').delete().eq('project_id', projectId);
  if (error) return { error: error.message };
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}
