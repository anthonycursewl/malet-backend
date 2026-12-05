import { IsIn, IsOptional } from 'class-validator';
import {
  SUBSCRIPTION_LIST_FILTERS,
  SubscriptionListFilter,
} from '../../../domain/constants';

export class SubscriptionsQueryDto {
  @IsOptional()
  @IsIn([...SUBSCRIPTION_LIST_FILTERS], {
    message: `status must be one of: ${SUBSCRIPTION_LIST_FILTERS.join(', ')}`,
  })
  status?: SubscriptionListFilter;
}
