-- ═══════════════════════════════════════════════════════════════════════════
-- Etapas: fecha REAL de término (sesión 46, dic 2026) — Mercado Energy
--
-- Al marcar una etapa al 100% se registra cuándo terminó de verdad (por defecto
-- la fecha planificada). Sirve para ver el desvío (días hábiles de atraso o
-- adelanto contra el plan) y aprender en qué etapas uno se atrasa. Las etapas
-- siguientes se encadenan desde la fecha real.
-- Ejecutar en el SQL Editor de Supabase.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE project_stages ADD COLUMN IF NOT EXISTS fin_real DATE;

COMMENT ON COLUMN project_stages.fin_real IS
  'Fecha real de término (solo con avance 100%). NULL = no terminada o sin registrar.';

-- Verificación
SELECT column_name, data_type FROM information_schema.columns
 WHERE table_name = 'project_stages' AND column_name = 'fin_real';
