export const SUBSCRIPTION_CATEGORIES = [
  'streaming',
  'software',
  'gym',
  'music',
  'cloud',
  'education',
  'other',
] as const;
export type SubscriptionCategory = (typeof SUBSCRIPTION_CATEGORIES)[number];

export const BILLING_CYCLES = [
  'weekly',
  'monthly',
  'quarterly',
  'yearly',
] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

export const SUBSCRIPTION_STATUSES = ['active', 'paused', 'cancelled'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/** Filtro de listado: un estado concreto o `all` (sin filtro). */
export const SUBSCRIPTION_LIST_FILTERS = [
  ...SUBSCRIPTION_STATUSES,
  'all',
] as const;
export type SubscriptionListFilter = (typeof SUBSCRIPTION_LIST_FILTERS)[number];

export const DEFAULT_SUBSCRIPTION_STATUS: SubscriptionStatus = 'active';
export const DEFAULT_AUTO_RENEW = true;
export const DEFAULT_ALERT_DAYS_BEFORE = 3;
export const MIN_ALERT_DAYS_BEFORE = 0;
export const MAX_ALERT_DAYS_BEFORE = 30;
export const DEFAULT_CURRENCY = 'USD';

export const MIN_BILLING_DAY = 1;
export const MAX_BILLING_DAY = 31;

export const MAX_SUBSCRIPTION_NAME_LENGTH = 120;
export const MAX_SUBSCRIPTION_PLAN_LENGTH = 120;
export const MAX_SUBSCRIPTION_ICON_URL_LENGTH = 500;
export const MAX_SUBSCRIPTION_CURRENCY_LENGTH = 8;
export const MAX_SUBSCRIPTION_NOTES_LENGTH = 5000;

export const DEFAULT_UPCOMING_DAYS = 7;
export const MAX_UPCOMING_DAYS = 365;

/** Icono de suscripción: una imagen por petición, máximo 5 MB. */
export const SUBSCRIPTION_ICON_MAX_BYTES = 5 * 1024 * 1024;
export const SUBSCRIPTION_ICON_MAX_WIDTH = 512;
export const SUBSCRIPTION_ICON_QUALITY = 82;

export function isSubscriptionCategory(
  value: string,
): value is SubscriptionCategory {
  return (SUBSCRIPTION_CATEGORIES as readonly string[]).includes(value);
}

export function isBillingCycle(value: string): value is BillingCycle {
  return (BILLING_CYCLES as readonly string[]).includes(value);
}

export function isSubscriptionStatus(
  value: string,
): value is SubscriptionStatus {
  return (SUBSCRIPTION_STATUSES as readonly string[]).includes(value);
}
