import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  BILLING_CYCLES,
  MAX_ALERT_DAYS_BEFORE,
  MAX_BILLING_DAY,
  MAX_SUBSCRIPTION_CURRENCY_LENGTH,
  MAX_SUBSCRIPTION_ICON_URL_LENGTH,
  MAX_SUBSCRIPTION_NAME_LENGTH,
  MAX_SUBSCRIPTION_NOTES_LENGTH,
  MAX_SUBSCRIPTION_PLAN_LENGTH,
  MIN_ALERT_DAYS_BEFORE,
  MIN_BILLING_DAY,
  SUBSCRIPTION_CATEGORIES,
  SUBSCRIPTION_STATUSES,
} from '../../domain/constants';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DATE_MESSAGE = 'must be a valid ISO date (YYYY-MM-DD)';

export class UpdateSubscriptionDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_SUBSCRIPTION_NAME_LENGTH)
  name?: string;

  @IsOptional()
  @IsIn([...SUBSCRIPTION_CATEGORIES], {
    message: `category must be one of: ${SUBSCRIPTION_CATEGORIES.join(', ')}`,
  })
  category?: (typeof SUBSCRIPTION_CATEGORIES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(MAX_SUBSCRIPTION_PLAN_LENGTH)
  plan?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_SUBSCRIPTION_ICON_URL_LENGTH)
  icon_url?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'amount must be a number with at most 2 decimals' },
  )
  @Min(0, { message: 'amount must be greater than or equal to 0' })
  amount?: number;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_SUBSCRIPTION_CURRENCY_LENGTH)
  currency?: string;

  @IsOptional()
  @IsIn([...BILLING_CYCLES], {
    message: `billing_cycle must be one of: ${BILLING_CYCLES.join(', ')}`,
  })
  billing_cycle?: (typeof BILLING_CYCLES)[number];

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'billing_day must be an integer' })
  @Min(MIN_BILLING_DAY, {
    message: `billing_day must be between ${MIN_BILLING_DAY} and ${MAX_BILLING_DAY}`,
  })
  @Max(MAX_BILLING_DAY, {
    message: `billing_day must be between ${MIN_BILLING_DAY} and ${MAX_BILLING_DAY}`,
  })
  billing_day?: number | null;

  @IsOptional()
  @IsString()
  @Matches(DATE_ONLY, { message: `activation_date ${DATE_MESSAGE}` })
  activation_date?: string;

  @IsOptional()
  @IsString()
  @Matches(DATE_ONLY, { message: `next_charge_date ${DATE_MESSAGE}` })
  next_charge_date?: string;

  @IsOptional()
  @IsBoolean()
  auto_renew?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'alert_days_before must be an integer' })
  @Min(MIN_ALERT_DAYS_BEFORE)
  @Max(MAX_ALERT_DAYS_BEFORE)
  alert_days_before?: number;

  @IsOptional()
  @IsIn([...SUBSCRIPTION_STATUSES], {
    message: `status must be one of: ${SUBSCRIPTION_STATUSES.join(', ')}`,
  })
  status?: (typeof SUBSCRIPTION_STATUSES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(MAX_SUBSCRIPTION_NOTES_LENGTH)
  notes?: string | null;
}
