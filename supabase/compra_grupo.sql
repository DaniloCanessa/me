-- ═══════════════════════════════════════════════════════════════════════════
-- Compras agrupadas (sesión 45, 23 nov 2026) — Mercado Energy
--
-- Varias líneas de project_purchases (una por ítem) que son UNA misma compra /
-- factura comparten grupo_id. La factura (folio + PDF) y el comprobante de pago
-- se adjuntan una sola vez para todo el grupo.
-- Ejecutar en el SQL Editor de Supabase.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE project_purchases ADD COLUMN IF NOT EXISTS grupo_id UUID;
CREATE INDEX IF NOT EXISTS idx_project_purchases_grupo ON project_purchases (grupo_id) WHERE grupo_id IS NOT NULL;

-- Agrupa las compras ya registradas con "Factura con varios ítems"
-- (se insertaron juntas: mismo proyecto, proveedor, tipo e instante de creación).
WITH g AS (
  SELECT project_id, created_at, tipo, COALESCE(proveedor, '') AS prov, gen_random_uuid() AS gid
    FROM project_purchases
   WHERE grupo_id IS NULL
   GROUP BY project_id, created_at, tipo, COALESCE(proveedor, '')
  HAVING COUNT(*) > 1
)
UPDATE project_purchases p
   SET grupo_id = g.gid
  FROM g
 WHERE p.project_id = g.project_id AND p.created_at = g.created_at
   AND p.tipo = g.tipo AND COALESCE(p.proveedor, '') = g.prov
   AND p.grupo_id IS NULL;

-- Verificación
SELECT grupo_id, proveedor, COUNT(*) AS lineas, SUM(monto_clp) AS monto
  FROM project_purchases WHERE grupo_id IS NOT NULL GROUP BY grupo_id, proveedor;
