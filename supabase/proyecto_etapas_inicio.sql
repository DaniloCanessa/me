-- ═══════════════════════════════════════════════════════════════════════════
-- Etapas: fecha de inicio manual (sesión 45, 23 nov 2026) — Mercado Energy
--
-- Por defecto la etapa parte al terminar la anterior (o con ella si es
-- paralela). Si inicio_manual tiene fecha, la etapa parte ese día (o el lunes
-- siguiente si cae en fin de semana) y las siguientes se encadenan desde ella.
-- Ejecutar en el SQL Editor de Supabase DESPUÉS de proyecto_etapas.sql.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE project_stages ADD COLUMN IF NOT EXISTS inicio_manual DATE;

-- Verificación
SELECT column_name, data_type FROM information_schema.columns
 WHERE table_name = 'project_stages' AND column_name = 'inicio_manual';
