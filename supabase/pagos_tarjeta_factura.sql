-- ═══════════════════════════════════════════════════════════════════════════
-- Pagos con tarjeta + factura de venta por pago (sesión 45, 23 nov 2026)
-- Mercado Energy
--
-- 1) Comisión de Transbank editable en /admin/config (antes fija en el código,
--    1,27% neto + IVA). Se usa para el "Pago con tarjeta" de las cotizaciones.
-- 2) Método 'debito' (tarjeta de débito). 'credito' pasa a mostrarse como
--    "Tarjeta de crédito" (sin cambiar el valor guardado).
-- 3) project_payments.comision_clp: al adjuntar la factura de venta a un pago
--    con tarjeta, comisión = total de la factura − monto depositado.
--    La factura queda en sales_invoices y se enlaza al pago vía
--    sales_invoice_payments.project_payment_id (tabla ya existente).
-- Ejecutar en el SQL Editor de Supabase.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1) Comisión configurable
INSERT INTO config_parameters (key, value, category, description) VALUES
  ('pagos.comision_tarjeta_pct', to_jsonb(1.27), 'pagos',
   'Comisión Transbank en % NETO (sin IVA). El pago con tarjeta de la cotización = total × (1 + % × 1,19)')
ON CONFLICT (key) DO NOTHING;

-- 2) Métodos de pago: agrega 'debito'
ALTER TABLE project_payments DROP CONSTRAINT IF EXISTS project_payments_metodo_check;
ALTER TABLE project_payments ADD CONSTRAINT project_payments_metodo_check
  CHECK (metodo IN ('transferencia', 'cheque', 'efectivo', 'credito', 'debito', 'otro'));

ALTER TABLE sales_invoice_payments DROP CONSTRAINT IF EXISTS sales_invoice_payments_metodo_check;
ALTER TABLE sales_invoice_payments ADD CONSTRAINT sales_invoice_payments_metodo_check
  CHECK (metodo IN ('transferencia', 'cheque', 'efectivo', 'credito', 'debito', 'otro'));

-- 3) Comisión registrada por pago
ALTER TABLE project_payments
  ADD COLUMN IF NOT EXISTS comision_clp NUMERIC NOT NULL DEFAULT 0;

COMMENT ON COLUMN project_payments.monto_clp IS
  'Monto recibido en la cuenta (en tarjeta: lo que depositó Transbank).';
COMMENT ON COLUMN project_payments.comision_clp IS
  'Comisión de Transbank (c/IVA) = total de la factura de venta − monto depositado. 0 si no es tarjeta o no tiene factura.';

-- Verificación
SELECT key, value, category FROM config_parameters WHERE key = 'pagos.comision_tarjeta_pct';
SELECT column_name FROM information_schema.columns
 WHERE table_name = 'project_payments' AND column_name = 'comision_clp';
