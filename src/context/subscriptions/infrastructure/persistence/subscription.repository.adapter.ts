import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma.service';
import {
  BillingCycle,
  SubscriptionCategory,
  SubscriptionStatus,
} from '../../domain/constants';
import { Subscription } from '../../domain/entities/subscription.entity';
import {
  ListSubscriptionsOptions,
  SubscriptionRepository,
  UpcomingSubscriptionsOptions,
} from '../../domain/ports/out/subscription.repository';

@Injectable()
export class SubscriptionRepositoryAdapter implements SubscriptionRepository {
  constructor(private readonly prisma: PrismaService) {}

  private toEntity(row: any): Subscription {
    return Subscription.fromPrimitives({
      ...row,
      category: row.category as SubscriptionCategory,
      billing_cycle: row.billing_cycle as BillingCycle,
      status: row.status as SubscriptionStatus,
      amount: Number(row.amount),
      deleted_at: row.deleted_at ?? null,
    });
  }

  async save(subscription: Subscription): Promise<Subscription> {
    const data = subscription.toPrimitives();

    const created = await this.prisma.subscriptions.create({
      data: {
        id: data.id,
        user_id: data.user_id,
        name: data.name,
        category: data.category,
        plan: data.plan ?? null,
        icon_url: data.icon_url ?? null,
        amount: data.amount,
        currency: data.currency,
        billing_cycle: data.billing_cycle,
        billing_day: data.billing_day ?? null,
        activation_date: data.activation_date,
        next_charge_date: data.next_charge_date,
        auto_renew: data.auto_renew,
        alert_days_before: data.alert_days_before,
        status: data.status,
        notes: data.notes ?? null,
        last_charged_at: data.last_charged_at ?? null,
        created_at: data.created_at,
        updated_at: data.updated_at,
        deleted_at: null,
      },
    });

    return this.toEntity(created);
  }

  async findById(
    user_id: string,
    id: string,
    include_deleted = false,
  ): Promise<Subscription | null> {
    const row = await this.prisma.subscriptions.findFirst({
      where: { id, user_id },
    });

    if (!row || (!include_deleted && row.deleted_at !== null)) {
      return null;
    }

    return this.toEntity(row);
  }

  async findMany(options: ListSubscriptionsOptions): Promise<Subscription[]> {
    const { user_id, status } = options;

    const rows = await this.prisma.subscriptions.findMany({
      where: {
        user_id,
        deleted_at: null,
        ...(status && { status }),
      },
      orderBy: [{ next_charge_date: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    });

    return rows.map((row) => this.toEntity(row));
  }

  async findDeleted(user_id: string): Promise<Subscription[]> {
    const rows = await this.prisma.subscriptions.findMany({
      where: {
        user_id,
        deleted_at: { not: null },
      },
      orderBy: [{ deleted_at: 'desc' }, { id: 'desc' }],
    });

    return rows.map((row) => this.toEntity(row));
  }

  async findUpcoming(
    options: UpcomingSubscriptionsOptions,
  ): Promise<Subscription[]> {
    const { user_id, from, to } = options;

    const rows = await this.prisma.subscriptions.findMany({
      where: {
        user_id,
        deleted_at: null,
        status: 'active',
        auto_renew: true,
        next_charge_date: { gte: from, lte: to },
      },
      orderBy: [{ next_charge_date: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    });

    return rows.map((row) => this.toEntity(row));
  }

  async update(subscription: Subscription): Promise<Subscription> {
    const data = subscription.toPrimitives();

    const updated = await this.prisma.subscriptions.update({
      where: { id: data.id },
      data: {
        name: data.name,
        category: data.category,
        plan: data.plan ?? null,
        icon_url: data.icon_url ?? null,
        amount: data.amount,
        currency: data.currency,
        billing_cycle: data.billing_cycle,
        billing_day: data.billing_day ?? null,
        activation_date: data.activation_date,
        next_charge_date: data.next_charge_date,
        auto_renew: data.auto_renew,
        alert_days_before: data.alert_days_before,
        status: data.status,
        notes: data.notes ?? null,
        last_charged_at: data.last_charged_at ?? null,
        updated_at: data.updated_at,
      },
    });

    return this.toEntity(updated);
  }

  async delete(id: string): Promise<Subscription> {
    const now = new Date();
    const deleted = await this.prisma.subscriptions.update({
      where: { id },
      data: { deleted_at: now, updated_at: now },
    });

    return this.toEntity(deleted);
  }

  async restore(id: string): Promise<Subscription> {
    const restored = await this.prisma.subscriptions.update({
      where: { id },
      data: { deleted_at: null, updated_at: new Date() },
    });

    return this.toEntity(restored);
  }

  async hardDelete(id: string): Promise<void> {
    await this.prisma.subscriptions.delete({ where: { id } });
  }
}
