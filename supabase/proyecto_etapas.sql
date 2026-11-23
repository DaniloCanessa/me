-- ═══════════════════════════════════════════════════════════════════════════
-- Etapas del proyecto — Carta Gantt (sesión 45, 23 nov 2026)
-- Mercado Energy
--
-- Cada etapa tiene una duración en días HÁBILES (lun–vie) y parte cuando
-- termina la anterior; con `paralela` parte junto con la anterior. Las fechas
-- NO se guardan: se calculan desde projects.fecha_inicio y el orden
-- (sort_order), así al reordenar o alargar una etapa todo se corre solo.
-- Ejecutar en el SQL Editor de Supabase.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS project_stages (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id    UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  nombre        TEXT NOT NULL,
  responsable   TEXT,                                   -- iniciales (DC, ERNC…)
  duracion_dias INTEGER NOT NULL DEFAULT 1 CHECK (duracion_dias BETWEEN 1 AND 365),
  paralela      BOOLEAN NOT NULL DEFAULT false,         -- parte junto con la etapa anterior
  avance_pct    INTEGER NOT NULL DEFAULT 0 CHECK (avance_pct BETWEEN 0 AND 100),
  notas         TEXT,
  sort_order    INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_project_stages_project ON project_stages (project_id, sort_order);

-- Verificación
SELECT column_name FROM information_schema.columns
 WHERE table_name = 'project_stages' ORDER BY ordinal_position;
