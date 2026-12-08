import { Subscription } from '../../entities/subscription.entity';
import { SubscriptionStatus } from '../../constants';

export const SUBSCRIPTION_REPOSITORY_PORT = Symbol(
  'SUBSCRIPTION_REPOSITORY_PORT',
);

export interface ListSubscriptionsOptions {
  user_id: string;
  status?: SubscriptionStatus;
}

export interface UpcomingSubscriptionsOptions {
  user_id: string;
  from: Date;
  to: Date;
}

export interface SubscriptionRepository {
  save(subscription: Subscription): Promise<Subscription>;
  findById(
    user_id: string,
    id: string,
    include_deleted?: boolean,
  ): Promise<Subscription | null>;
  findMany(options: ListSubscriptionsOptions): Promise<Subscription[]>;
  /** Suscripciones con borrado lógico, de la más reciente a la más antigua. */
  findDeleted(user_id: string): Promise<Subscription[]>;
  /** Suscripciones activas con renovación y cobro dentro de [from, to]. */
  findUpcoming(options: UpcomingSubscriptionsOptions): Promise<Subscription[]>;
  update(subscription: Subscription): Promise<Subscription>;
  delete(id: string): Promise<Subscription>;
  restore(id: string): Promise<Subscription>;
  hardDelete(id: string): Promise<void>;
}
