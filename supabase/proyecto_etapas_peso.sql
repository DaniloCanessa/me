-- ═══════════════════════════════════════════════════════════════════════════
-- Etapas: peso en el avance del proyecto (sesión 46, dic 2026) — Mercado Energy
--
-- peso_pct = % del proyecto que representa la etapa (los de un proyecto suman 100).
-- Si TODAS las etapas del proyecto tienen peso NULL, el avance se pondera por
-- días hábiles (como antes). Si alguna tiene peso, se usan los pesos (las que
-- no tengan cuentan 0).
-- Ejecutar en el SQL Editor de Supabase.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE project_stages ADD COLUMN IF NOT EXISTS peso_pct NUMERIC
  CHECK (peso_pct IS NULL OR (peso_pct >= 0 AND peso_pct <= 100));

-- Verificación
SELECT column_name, data_type FROM information_schema.columns
 WHERE table_name = 'project_stages' AND column_name = 'peso_pct';
