import { Subscription } from '../../entities/subscription.entity';
import { SubscriptionListFilter } from '../../constants';
import { SubscriptionSummary } from '../../subscription-summary';
import { CreateSubscriptionDto } from '../../../application/dtos/create-subscription.dto';
import { UpdateSubscriptionDto } from '../../../application/dtos/update-subscription.dto';

export const SUBSCRIPTIONS_USECASE = Symbol('SUBSCRIPTIONS_USECASE');

export interface UpcomingSubscription {
  subscription: Subscription;
  days_until: number;
}

/** Icono subido para una suscripción (URL absoluta del storage). */
export interface SubscriptionIconResult {
  url: string;
}

export interface SubscriptionsUseCase {
  create(user_id: string, dto: CreateSubscriptionDto): Promise<Subscription>;
  list(
    user_id: string,
    status?: SubscriptionListFilter,
  ): Promise<Subscription[]>;
  listDeleted(user_id: string): Promise<Subscription[]>;
  summary(user_id: string): Promise<SubscriptionSummary>;
  upcoming(user_id: string, days?: number): Promise<UpcomingSubscription[]>;
  getById(
    user_id: string,
    id: string,
    include_deleted?: boolean,
  ): Promise<Subscription>;
  update(
    user_id: string,
    id: string,
    dto: UpdateSubscriptionDto,
  ): Promise<Subscription>;
  markCharged(user_id: string, id: string): Promise<Subscription>;
  softDelete(user_id: string, id: string): Promise<Subscription>;
  restore(user_id: string, id: string): Promise<Subscription>;
  hardDelete(user_id: string, id: string): Promise<void>;
  uploadIcon(
    user_id: string,
    file: Express.Multer.File,
  ): Promise<SubscriptionIconResult>;
}
