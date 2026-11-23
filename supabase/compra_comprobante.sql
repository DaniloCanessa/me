-- ═══════════════════════════════════════════════════════════════════════════
-- Comprobante de pago en compras del proyecto (sesión 45, 23 nov 2026)
-- Mercado Energy
--
-- Cuando se paga a un proveedor por internet y la factura llega después, se
-- adjunta el comprobante de la transferencia al anticipo (o a la factura).
-- El archivo va al bucket privado 'receipts', prefijo comprobantes/.
-- Ejecutar en el SQL Editor de Supabase.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE project_purchases
  ADD COLUMN IF NOT EXISTS comprobante_path TEXT;

COMMENT ON COLUMN project_purchases.comprobante_path IS
  'Comprobante de pago al proveedor (transferencia, etc.) en bucket receipts/comprobantes/.';

-- Verificación
SELECT column_name FROM information_schema.columns
 WHERE table_name = 'project_purchases' AND column_name = 'comprobante_path';
