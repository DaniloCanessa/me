// Formas de pago frecuentes de las cotizaciones. La primera es la que se
// escribe por defecto en las condiciones comerciales de una cotización nueva.

export const FORMA_PAGO_DEFAULT = '70% de anticipo al confirmar, 30% contra entrega.';

export const FORMAS_PAGO = [
  FORMA_PAGO_DEFAULT,
  '50% de anticipo al confirmar, 50% contra entrega.',
  '30% de anticipo al confirmar, 70% contra entrega.',
  '40% al confirmar, 40% a la llegada de los equipos, 20% contra entrega.',
  '100% al confirmar la compra.',
];

// Comisión de Transbank en % NETO (sin IVA). El valor vigente vive en
// /admin/config (pagos.comision_tarjeta_pct); este es el respaldo si no existe.
export const COMISION_TARJETA_PCT_DEFAULT = 1.27;

// Total a cobrar con tarjeta: se recarga la comisión más su IVA.
export function totalConTarjeta(total: number, comisionPct: number): number {
  return Math.round(total * (1 + (comisionPct / 100) * 1.19));
}

// Totales de una venta (cotización o proyecto), igual que una factura del SII:
// neto entero, IVA = 19% del neto redondeado y total = neto + IVA. Es la ÚNICA
// forma de calcularlos: la usan el editor y el PDF de la cotización, la base
// (quotes.total_clp) y el proyecto, para que todos muestren el mismo número.
export type LineaVenta = { unit_price_clp: number; quantity: number; discount_percent: number };

export function totalesVenta(lineas: LineaVenta[]): { neto: number; iva: number; total: number } {
  const neto = Math.round(lineas.reduce(
    (acc, l) => acc + l.unit_price_clp * l.quantity * (1 - (l.discount_percent ?? 0) / 100), 0));
  const iva = Math.round(neto * 0.19);
  return { neto, iva, total: neto + iva };
}
