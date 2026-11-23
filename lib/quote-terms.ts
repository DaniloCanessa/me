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
