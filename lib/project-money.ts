// Montos de los costos adicionales de un proyecto y su aprobación por el cliente.
// Lo usan la ficha del proyecto (cliente) y el prellenado de facturas de venta.

import type { ProjectCost, AprobacionCosto, MotivoCosto } from '@/lib/db/projects';
import { totalesVenta, totalConTarjeta } from '@/lib/quote-terms';

const IVA = 1.19;

// Costo con IVA (respeta con_iva; los costos sin el campo se asumen netos).
export function costoConIva(c: Pick<ProjectCost, 'monto_clp' | 'con_iva'>): number {
  return c.con_iva ? c.monto_clp : Math.round(c.monto_clp * IVA);
}

export function costoSinIva(c: Pick<ProjectCost, 'monto_clp' | 'con_iva'>): number {
  return c.con_iva ? Math.round(c.monto_clp / IVA) : c.monto_clp;
}

// Lo que el cliente paga por un costo adicional (c/IVA). Solo si lo aprobó;
// sin monto propio se le cobra lo que costó.
export function cobroCosto(c: Pick<ProjectCost, 'monto_clp' | 'con_iva' | 'aprobacion_cliente' | 'cobro_clp'>): number {
  if (c.aprobacion_cliente !== 'aprobado') return 0;
  return c.cobro_clp ?? costoConIva(c);
}

export const APROBACION_LABELS: Record<AprobacionCosto, string> = {
  pendiente: 'Pendiente de aprobación',
  aprobado:  'Aprobado: lo paga el cliente',
  rechazado: 'No aprobado: lo asume Mercado Energy',
};

export const APROBACION_CORTA: Record<AprobacionCosto, string> = {
  pendiente: 'Pendiente',
  aprobado:  'Lo paga el cliente',
  rechazado: 'Lo asumimos',
};

export const MOTIVO_LABELS: Record<MotivoCosto, string> = {
  pedido_cliente: 'Adicional pedido por el cliente',
  mayor_costo:    'Algo salió más caro',
  error_proyecto: 'Error nuestro en el proyecto',
  otro:           'Otro',
};

// ─── Resumen de cobro al cliente ─────────────────────────────────────────────
// ÚNICO cálculo de lo que el cliente debe pagar: lo usan la ficha del proyecto
// y el PDF "Estado de cuenta", para que muestren siempre los mismos números.

export type FormaPago = 'contado' | 'tarjeta' | null | undefined;

type ItemVenta = { unit_price_clp: number; quantity: number; discount_percent: number };
type PagoCliente = { monto_clp: number; metodo: string; comision_clp?: number | null };

export function esPagoConTarjeta(metodo: string): boolean {
  return metodo === 'credito' || metodo === 'debito';
}

// Comisión Transbank de un pago: la real (pago con factura) o, si fue con
// tarjeta y aún no se conoce, estimada con el mismo recargo de la cotización.
export function comisionDePago(p: PagoCliente, pctTarjeta: number): number {
  if ((p.comision_clp ?? 0) > 0) return p.comision_clp ?? 0;
  return esPagoConTarjeta(p.metodo) ? totalConTarjeta(p.monto_clp, pctTarjeta) - p.monto_clp : 0;
}

// Lo que pagó el cliente en un pago = lo depositado + lo que retuvo Transbank.
export function pagadoPorCliente(p: PagoCliente, pctTarjeta: number): number {
  return p.monto_clp + comisionDePago(p, pctTarjeta);
}

export function resumenCobro(args: {
  items: ItemVenta[];
  costs: Parameters<typeof cobroCosto>[0][];
  payments: PagoCliente[];
  formaPago: FormaPago;
  pctTarjeta: number;
}) {
  const { items, costs, payments, formaPago, pctTarjeta } = args;
  const esTarjeta = formaPago === 'tarjeta';
  const cotizacion   = totalesVenta(items);                          // neto, iva, total (contado)
  const extrasCobro  = costs.reduce((s, c) => s + cobroCosto(c), 0); // adicionales aprobados, c/IVA
  const totalContado = cotizacion.total + extrasCobro;
  const total        = esTarjeta ? totalConTarjeta(totalContado, pctTarjeta) : totalContado;
  const recargo      = total - totalContado;
  const totalPagado  = payments.reduce((s, p) => s + pagadoPorCliente(p, pctTarjeta), 0);
  const saldo        = total - totalPagado;
  return { esTarjeta, cotizacion, extrasCobro, totalContado, recargo, total, totalPagado, saldo };
}
