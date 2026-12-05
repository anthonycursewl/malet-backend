import { BadRequestException } from '@nestjs/common';
import { BillingCycle } from './constants';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Parsea una fecha `YYYY-MM-DD` a medianoche UTC. `@db.Date` solo conserva la
 * parte de fecha, así que toda la aritmética de calendario se hace en UTC.
 */
export function parseDateOnly(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  if (!match) {
    throw new BadRequestException('date must be a valid ISO date (YYYY-MM-DD)');
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new BadRequestException('date must be a valid ISO date (YYYY-MM-DD)');
  }

  return date;
}

/** Serializa una fecha a `YYYY-MM-DD` (componentes UTC). */
export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Normaliza cualquier instante a la medianoche UTC de su día. */
export function startOfUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

/** Diferencia en días de calendario (positiva si `to` es posterior). */
export function daysBetween(from: Date, to: Date): number {
  const start = startOfUtcDay(from).getTime();
  const end = startOfUtcDay(to).getTime();
  return Math.round((end - start) / DAY_MS);
}

/** Cantidad de días del mes (monthIndex 0-11), con años bisiestos. */
export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/**
 * Suma meses conservando el día, acotándolo al último del mes destino:
 * 31 de enero + 1 mes = 28/29 de febrero; 31 de marzo + 1 mes = 30 de abril.
 */
export function addMonthsClamped(
  date: Date,
  months: number,
  preferredDay?: number,
): Date {
  const targetMonth = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1),
  );
  const year = targetMonth.getUTCFullYear();
  const monthIndex = targetMonth.getUTCMonth();
  const day = Math.min(
    preferredDay ?? date.getUTCDate(),
    daysInMonth(year, monthIndex),
  );

  return new Date(Date.UTC(year, monthIndex, day));
}

/**
 * Avanza una fecha un ciclo de facturación. `billing_day` solo aplica al ciclo
 * mensual (día de corte); el resto conserva el día de la fecha original con
 * manejo de fin de mes.
 */
export function addBillingCycle(
  date: Date,
  cycle: BillingCycle,
  billingDay?: number | null,
): Date {
  switch (cycle) {
    case 'weekly':
      return addDays(date, 7);
    case 'monthly':
      return addMonthsClamped(date, 1, billingDay ?? undefined);
    case 'quarterly':
      return addMonthsClamped(date, 3);
    case 'yearly':
      return addMonthsClamped(date, 12);
  }
}

/**
 * Primer `billing_day` que cae en la fecha de activación o después. Si el día
 * no existe en el mes (31 en febrero), se usa el último del mes.
 */
function firstBillingDayOnOrAfter(activation: Date, billingDay: number): Date {
  const year = activation.getUTCFullYear();
  const monthIndex = activation.getUTCMonth();
  const day = Math.min(billingDay, daysInMonth(year, monthIndex));
  const candidate = new Date(Date.UTC(year, monthIndex, day));

  if (candidate.getTime() >= activation.getTime()) return candidate;

  const next = new Date(Date.UTC(year, monthIndex + 1, 1));
  const nextDay = Math.min(
    billingDay,
    daysInMonth(next.getUTCFullYear(), next.getUTCMonth()),
  );
  return new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth(), nextDay));
}

/**
 * Calcula `next_charge_date` cuando el cliente no lo envía:
 *  - mensual con `billing_day`: el próximo día de corte en/después de la
 *    activación.
 *  - resto de ciclos: activación + un ciclo.
 */
export function computeNextChargeDate(
  activationDate: Date,
  cycle: BillingCycle,
  billingDay?: number | null,
): Date {
  if (cycle === 'monthly' && billingDay != null) {
    return firstBillingDayOnOrAfter(activationDate, billingDay);
  }

  return addBillingCycle(activationDate, cycle);
}
