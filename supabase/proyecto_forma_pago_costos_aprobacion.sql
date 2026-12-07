-- ═══════════════════════════════════════════════════════════════════════════
-- Proyectos: forma de pago (contado / tarjeta) y aprobación de costos adicionales
-- Mercado Energy · Sesión 46 · Diciembre 2026
-- Ejecutar en Supabase SQL Editor
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Forma de pago acordada con el cliente al pasar de cotización a proyecto.
--    NULL = proyecto anterior a este cambio (sin definir; se trata como contado).
--    comision_tarjeta_pct guarda el % neto vigente al elegir tarjeta, para que
--    un cambio posterior en /admin/config no mueva lo ya acordado.
ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS forma_pago TEXT
    CHECK (forma_pago IN ('contado', 'tarjeta')),
  ADD COLUMN IF NOT EXISTS comision_tarjeta_pct NUMERIC;

-- 2. Costos adicionales: ¿los aprueba (y paga) el cliente?
--    pendiente  = se le está preguntando; aún no se cobra
--    aprobado   = el cliente lo paga: cobro_clp (c/IVA) se suma a lo que hay que cobrar
--    rechazado  = no lo aprueba: lo asume Mercado Energy (baja la utilidad)
ALTER TABLE project_costs
  ADD COLUMN IF NOT EXISTS aprobacion_cliente TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (aprobacion_cliente IN ('pendiente', 'aprobado', 'rechazado')),
  ADD COLUMN IF NOT EXISTS cobro_clp NUMERIC,
  ADD COLUMN IF NOT EXISTS motivo TEXT
    CHECK (motivo IN ('error_proyecto', 'mayor_costo', 'pedido_cliente', 'otro'));

COMMENT ON COLUMN project_costs.cobro_clp IS 'Monto CON IVA que se cobra al cliente cuando aprobacion_cliente = aprobado';

-- Los costos que ya existían siempre se restaron de la utilidad y nunca se
-- cobraron: quedan como "rechazado" (lo asume Mercado Energy) para que los
-- números de los proyectos actuales no cambien.
UPDATE project_costs SET aprobacion_cliente = 'rechazado'
WHERE created_at < NOW() AND aprobacion_cliente = 'pendiente' AND cobro_clp IS NULL;

-- Verificación
SELECT aprobacion_cliente, COUNT(*) FROM project_costs GROUP BY 1;
