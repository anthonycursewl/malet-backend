import {
  BillingCycle,
  SubscriptionCategory,
  SubscriptionStatus,
} from './constants';
import { formatDateOnly } from './billing-date';
import { Subscription } from './entities/subscription.entity';

/**
 * Forma pública de una suscripción: fechas date-only como `YYYY-MM-DD`,
 * `amount` como número (no como string de Decimal) y timestamps ISO.
 */
export interface SubscriptionView {
  id: string;
  user_id: string;
  name: string;
  category: SubscriptionCategory;
  plan: string | null;
  icon_url: string | null;
  amount: number;
  currency: string;
  billing_cycle: BillingCycle;
  billing_day: number | null;
  activation_date: string;
  next_charge_date: string;
  auto_renew: boolean;
  alert_days_before: number;
  status: SubscriptionStatus;
  notes: string | null;
  last_charged_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export function toSubscriptionView(
  subscription: Subscription,
): SubscriptionView {
  const data = subscription.toPrimitives();

  return {
    id: data.id,
    user_id: data.user_id,
    name: data.name,
    category: data.category,
    plan: data.plan,
    icon_url: data.icon_url,
    amount: Number(data.amount),
    currency: data.currency,
    billing_cycle: data.billing_cycle,
    billing_day: data.billing_day,
    activation_date: formatDateOnly(data.activation_date),
    next_charge_date: formatDateOnly(data.next_charge_date),
    auto_renew: data.auto_renew,
    alert_days_before: data.alert_days_before,
    status: data.status,
    notes: data.notes,
    last_charged_at: data.last_charged_at
      ? data.last_charged_at.toISOString()
      : null,
    created_at: data.created_at.toISOString(),
    updated_at: data.updated_at.toISOString(),
    deleted_at: data.deleted_at ? data.deleted_at.toISOString() : null,
  };
}
