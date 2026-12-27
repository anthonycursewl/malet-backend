import {
  BillingCycle,
  DEFAULT_ALERT_DAYS_BEFORE,
  DEFAULT_AUTO_RENEW,
  DEFAULT_CURRENCY,
  DEFAULT_SUBSCRIPTION_STATUS,
  SubscriptionCategory,
  SubscriptionStatus,
} from '../constants';
import { uuidv7 } from '../uuid-v7';

export interface SubscriptionPrimitives {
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
  activation_date: Date;
  next_charge_date: Date;
  auto_renew: boolean;
  alert_days_before: number;
  status: SubscriptionStatus;
  notes: string | null;
  last_charged_at: Date | null;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
}

export interface SubscriptionCreateInput {
  user_id: string;
  name: string;
  category: SubscriptionCategory;
  plan?: string | null;
  icon_url?: string | null;
  amount?: number;
  currency?: string;
  billing_cycle: BillingCycle;
  billing_day?: number | null;
  activation_date: Date;
  next_charge_date: Date;
  auto_renew?: boolean;
  alert_days_before?: number;
  status?: SubscriptionStatus;
  notes?: string | null;
}

export type SubscriptionUpdateInput = Partial<
  Pick<
    SubscriptionPrimitives,
    | 'name'
    | 'category'
    | 'plan'
    | 'icon_url'
    | 'amount'
    | 'currency'
    | 'billing_cycle'
    | 'billing_day'
    | 'activation_date'
    | 'next_charge_date'
    | 'auto_renew'
    | 'alert_days_before'
    | 'status'
    | 'notes'
  >
>;

export class Subscription {
  private readonly id: string;
  private readonly user_id: string;
  private readonly name: string;
  private readonly category: SubscriptionCategory;
  private readonly plan: string | null;
  private readonly icon_url: string | null;
  private readonly amount: number;
  private readonly currency: string;
  private readonly billing_cycle: BillingCycle;
  private readonly billing_day: number | null;
  private readonly activation_date: Date;
  private readonly next_charge_date: Date;
  private readonly auto_renew: boolean;
  private readonly alert_days_before: number;
  private readonly status: SubscriptionStatus;
  private readonly notes: string | null;
  private readonly last_charged_at: Date | null;
  private readonly created_at: Date;
  private readonly updated_at: Date;
  private readonly deleted_at: Date | null;

  private constructor(data: SubscriptionPrimitives) {
    this.id = data.id;
    this.user_id = data.user_id;
    this.name = data.name;
    this.category = data.category;
    this.plan = data.plan;
    this.icon_url = data.icon_url;
    this.amount = data.amount;
    this.currency = data.currency;
    this.billing_cycle = data.billing_cycle;
    this.billing_day = data.billing_day;
    this.activation_date = data.activation_date;
    this.next_charge_date = data.next_charge_date;
    this.auto_renew = data.auto_renew;
    this.alert_days_before = data.alert_days_before;
    this.status = data.status;
    this.notes = data.notes;
    this.last_charged_at = data.last_charged_at;
    this.created_at = data.created_at;
    this.updated_at = data.updated_at;
    this.deleted_at = data.deleted_at;
  }

  static create(data: SubscriptionCreateInput): Subscription {
    const now = new Date();
    return new Subscription({
      id: uuidv7(now.getTime()),
      user_id: data.user_id,
      name: data.name,
      category: data.category,
      plan: data.plan ?? null,
      icon_url: data.icon_url ?? null,
      amount: data.amount ?? 0,
      currency: data.currency ?? DEFAULT_CURRENCY,
      billing_cycle: data.billing_cycle,
      billing_day: data.billing_day ?? null,
      activation_date: data.activation_date,
      next_charge_date: data.next_charge_date,
      auto_renew: data.auto_renew ?? DEFAULT_AUTO_RENEW,
      alert_days_before: data.alert_days_before ?? DEFAULT_ALERT_DAYS_BEFORE,
      status: data.status ?? DEFAULT_SUBSCRIPTION_STATUS,
      notes: data.notes ?? null,
      last_charged_at: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });
  }

  static fromPrimitives(primitives: SubscriptionPrimitives): Subscription {
    return new Subscription({
      ...primitives,
      amount: Number(primitives.amount),
      plan: primitives.plan ?? null,
      icon_url: primitives.icon_url ?? null,
      billing_day: primitives.billing_day ?? null,
      notes: primitives.notes ?? null,
      last_charged_at: primitives.last_charged_at ?? null,
      deleted_at: primitives.deleted_at ?? null,
    });
  }

  toPrimitives(): SubscriptionPrimitives {
    return {
      id: this.id,
      user_id: this.user_id,
      name: this.name,
      category: this.category,
      plan: this.plan,
      icon_url: this.icon_url,
      amount: this.amount,
      currency: this.currency,
      billing_cycle: this.billing_cycle,
      billing_day: this.billing_day,
      activation_date: this.activation_date,
      next_charge_date: this.next_charge_date,
      auto_renew: this.auto_renew,
      alert_days_before: this.alert_days_before,
      status: this.status,
      notes: this.notes,
      last_charged_at: this.last_charged_at,
      created_at: this.created_at,
      updated_at: this.updated_at,
      deleted_at: this.deleted_at,
    };
  }

  getId(): string {
    return this.id;
  }

  getUserId(): string {
    return this.user_id;
  }

  getName(): string {
    return this.name;
  }

  getCategory(): SubscriptionCategory {
    return this.category;
  }

  getAmount(): number {
    return this.amount;
  }

  getCurrency(): string {
    return this.currency;
  }

  getBillingCycle(): BillingCycle {
    return this.billing_cycle;
  }

  getBillingDay(): number | null {
    return this.billing_day;
  }

  getActivationDate(): Date {
    return this.activation_date;
  }

  getNextChargeDate(): Date {
    return this.next_charge_date;
  }

  getStatus(): SubscriptionStatus {
    return this.status;
  }

  isAutoRenew(): boolean {
    return this.auto_renew;
  }

  isDeleted(): boolean {
    return this.deleted_at != null;
  }

  update(data: SubscriptionUpdateInput): Subscription {
    return new Subscription({
      id: this.id,
      user_id: this.user_id,
      name: data.name !== undefined ? data.name : this.name,
      category: data.category !== undefined ? data.category : this.category,
      plan: data.plan !== undefined ? data.plan : this.plan,
      icon_url: data.icon_url !== undefined ? data.icon_url : this.icon_url,
      amount: data.amount !== undefined ? data.amount : this.amount,
      currency: data.currency !== undefined ? data.currency : this.currency,
      billing_cycle:
        data.billing_cycle !== undefined
          ? data.billing_cycle
          : this.billing_cycle,
      billing_day:
        data.billing_day !== undefined ? data.billing_day : this.billing_day,
      activation_date:
        data.activation_date !== undefined
          ? data.activation_date
          : this.activation_date,
      next_charge_date:
        data.next_charge_date !== undefined
          ? data.next_charge_date
          : this.next_charge_date,
      auto_renew:
        data.auto_renew !== undefined ? data.auto_renew : this.auto_renew,
      alert_days_before:
        data.alert_days_before !== undefined
          ? data.alert_days_before
          : this.alert_days_before,
      status: data.status !== undefined ? data.status : this.status,
      notes: data.notes !== undefined ? data.notes : this.notes,
      last_charged_at: this.last_charged_at,
      created_at: this.created_at,
      updated_at: new Date(),
      deleted_at: this.deleted_at,
    });
  }

  markCharged(chargedAt: Date, nextChargeDate: Date): Subscription {
    return new Subscription({
      ...this.toPrimitives(),
      last_charged_at: chargedAt,
      next_charge_date: nextChargeDate,
      updated_at: new Date(),
    });
  }
}
