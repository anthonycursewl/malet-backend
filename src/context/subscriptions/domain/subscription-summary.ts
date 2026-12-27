import { BillingCycle } from './constants';
import { Subscription } from './entities/subscription.entity';

/** Total normalizado de las suscripciones activas de una moneda. */
export interface SubscriptionCurrencyTotal {
  currency: string;
  amount: number;
  count: number;
}

export interface SubscriptionSummaryCounts {
  all: number;
  active: number;
  paused: number;
  cancelled: number;
}

/**
 * Resumen listo para mostrar: los importes activos se normalizan a su
 * equivalente mensual y anual por moneda (no se mezclan divisas).
 */
export interface SubscriptionSummary {
  counts: SubscriptionSummaryCounts;
  monthly: SubscriptionCurrencyTotal[];
  yearly: SubscriptionCurrencyTotal[];
}

const MONTHLY_FACTOR: Record<BillingCycle, number> = {
  weekly: 52 / 12,
  monthly: 1,
  quarterly: 1 / 3,
  yearly: 1 / 12,
};

const YEARLY_FACTOR: Record<BillingCycle, number> = {
  weekly: 52,
  monthly: 12,
  quarterly: 4,
  yearly: 1,
};

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function addCurrencyTotal(
  bucket: Map<string, { amount: number; count: number }>,
  currency: string,
  amount: number,
): void {
  const current = bucket.get(currency) ?? { amount: 0, count: 0 };
  current.amount += amount;
  current.count += 1;
  bucket.set(currency, current);
}

function toCurrencyTotals(
  bucket: Map<string, { amount: number; count: number }>,
): SubscriptionCurrencyTotal[] {
  return [...bucket.entries()]
    .map(([currency, total]) => ({
      currency,
      amount: round2(total.amount),
      count: total.count,
    }))
    .sort(
      (a, b) => b.amount - a.amount || a.currency.localeCompare(b.currency),
    );
}

export function buildSubscriptionSummary(
  subscriptions: Subscription[],
): SubscriptionSummary {
  const counts: SubscriptionSummaryCounts = {
    all: 0,
    active: 0,
    paused: 0,
    cancelled: 0,
  };
  const monthly = new Map<string, { amount: number; count: number }>();
  const yearly = new Map<string, { amount: number; count: number }>();

  for (const subscription of subscriptions) {
    const status = subscription.getStatus();
    counts.all += 1;
    counts[status] += 1;

    if (status !== 'active') continue;

    const amount = Number(subscription.getAmount()) || 0;
    const currency = subscription.getCurrency();
    const cycle = subscription.getBillingCycle();

    addCurrencyTotal(monthly, currency, amount * MONTHLY_FACTOR[cycle]);
    addCurrencyTotal(yearly, currency, amount * YEARLY_FACTOR[cycle]);
  }

  return {
    counts,
    monthly: toCurrencyTotals(monthly),
    yearly: toCurrencyTotals(yearly),
  };
}
