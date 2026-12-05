import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { MAX_UPCOMING_DAYS } from '../../../domain/constants';

export class UpcomingSubscriptionsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'days must be an integer' })
  @Min(0)
  @Max(MAX_UPCOMING_DAYS)
  days?: number;
}
