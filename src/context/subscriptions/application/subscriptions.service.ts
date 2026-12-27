import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BillingCycle,
  DEFAULT_ALERT_DAYS_BEFORE,
  DEFAULT_CURRENCY,
  DEFAULT_SUBSCRIPTION_STATUS,
  DEFAULT_UPCOMING_DAYS,
  MAX_ALERT_DAYS_BEFORE,
  MAX_BILLING_DAY,
  MAX_SUBSCRIPTION_CURRENCY_LENGTH,
  MAX_UPCOMING_DAYS,
  MIN_ALERT_DAYS_BEFORE,
  MIN_BILLING_DAY,
  SUBSCRIPTION_CATEGORIES,
  SUBSCRIPTION_ICON_MAX_BYTES,
  SUBSCRIPTION_ICON_MAX_WIDTH,
  SUBSCRIPTION_ICON_QUALITY,
  SUBSCRIPTION_STATUSES,
  SubscriptionCategory,
  SubscriptionListFilter,
  SubscriptionStatus,
  isBillingCycle,
  isSubscriptionCategory,
  isSubscriptionStatus,
} from '../domain/constants';
import {
  addBillingCycle,
  addDays,
  computeNextChargeDate,
  daysBetween,
  parseDateOnly,
  startOfUtcDay,
} from '../domain/billing-date';
import {
  Subscription,
  SubscriptionUpdateInput,
} from '../domain/entities/subscription.entity';
import {
  buildSubscriptionSummary,
  SubscriptionSummary,
} from '../domain/subscription-summary';
import {
  SUBSCRIPTION_REPOSITORY_PORT,
  SubscriptionRepository,
} from '../domain/ports/out/subscription.repository';
import {
  SubscriptionIconResult,
  SubscriptionsUseCase,
  UpcomingSubscription,
} from '../domain/ports/in/subscriptions.usecase';
import {
  FILE_STORAGE_PORT,
  FileStoragePort,
} from 'src/shared/infrastructure/file-storage/file-storage.port';
import {
  IMAGE_PROCESSOR_PORT,
  ImageProcessorPort,
} from 'src/shared/infrastructure/image-processing/image-processor.port';
import { CreateSubscriptionDto } from './dtos/create-subscription.dto';
import { UpdateSubscriptionDto } from './dtos/update-subscription.dto';

@Injectable()
export class SubscriptionsService implements SubscriptionsUseCase {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_PORT)
    private readonly subscriptionRepository: SubscriptionRepository,
    @Inject(FILE_STORAGE_PORT)
    private readonly fileStorage: FileStoragePort,
    @Inject(IMAGE_PROCESSOR_PORT)
    private readonly imageProcessor: ImageProcessorPort,
  ) {}

  async create(
    user_id: string,
    dto: CreateSubscriptionDto,
  ): Promise<Subscription> {
    const category = this.assertCategory(dto.category);
    const cycle = this.assertBillingCycle(dto.billing_cycle);
    this.assertBillingDay(dto.billing_day);
    this.assertAmount(dto.amount ?? 0);
    this.assertAlertDays(dto.alert_days_before ?? DEFAULT_ALERT_DAYS_BEFORE);
    this.assertStatus(dto.status ?? DEFAULT_SUBSCRIPTION_STATUS);
    this.assertName(dto.name);

    const activationDate = parseDateOnly(dto.activation_date);
    const billingDay = dto.billing_day ?? null;
    const nextChargeDate = dto.next_charge_date
      ? parseDateOnly(dto.next_charge_date)
      : computeNextChargeDate(activationDate, cycle, billingDay);

    const subscription = Subscription.create({
      user_id,
      name: dto.name.trim(),
      category,
      plan: dto.plan?.trim() || null,
      icon_url: dto.icon_url?.trim() || null,
      amount: this.round2(dto.amount ?? 0),
      currency: this.normalizeCurrency(dto.currency),
      billing_cycle: cycle,
      billing_day: billingDay,
      activation_date: activationDate,
      next_charge_date: nextChargeDate,
      auto_renew: dto.auto_renew,
      alert_days_before: dto.alert_days_before ?? DEFAULT_ALERT_DAYS_BEFORE,
      status: dto.status ?? DEFAULT_SUBSCRIPTION_STATUS,
      notes: dto.notes ?? null,
    });

    return this.subscriptionRepository.save(subscription);
  }

  async list(
    user_id: string,
    status?: SubscriptionListFilter,
  ): Promise<Subscription[]> {
    const filter = status ?? DEFAULT_SUBSCRIPTION_STATUS;

    if (filter !== 'all' && !isSubscriptionStatus(filter)) {
      throw new BadRequestException(
        `status must be one of: active, paused, cancelled, all`,
      );
    }

    return this.subscriptionRepository.findMany({
      user_id,
      status: filter === 'all' ? undefined : filter,
    });
  }

  async listDeleted(user_id: string): Promise<Subscription[]> {
    return this.subscriptionRepository.findDeleted(user_id);
  }

  async summary(user_id: string): Promise<SubscriptionSummary> {
    const subscriptions = await this.subscriptionRepository.findMany({
      user_id,
    });

    return buildSubscriptionSummary(subscriptions);
  }

  async upcoming(
    user_id: string,
    days: number = DEFAULT_UPCOMING_DAYS,
  ): Promise<UpcomingSubscription[]> {
    if (!Number.isInteger(days) || days < 0 || days > MAX_UPCOMING_DAYS) {
      throw new BadRequestException(
        `days must be an integer between 0 and ${MAX_UPCOMING_DAYS}`,
      );
    }

    const today = startOfUtcDay(new Date());
    const until = addDays(today, days);
    const rows = await this.subscriptionRepository.findUpcoming({
      user_id,
      from: today,
      to: until,
    });

    return rows.map((subscription) => ({
      subscription,
      days_until: daysBetween(today, subscription.getNextChargeDate()),
    }));
  }

  async getById(
    user_id: string,
    id: string,
    include_deleted = false,
  ): Promise<Subscription> {
    const subscription = await this.subscriptionRepository.findById(
      user_id,
      id,
      include_deleted,
    );

    if (!subscription) {
      throw new NotFoundException('Subscription not found');
    }

    return subscription;
  }

  async update(
    user_id: string,
    id: string,
    dto: UpdateSubscriptionDto,
  ): Promise<Subscription> {
    const existing = await this.getById(user_id, id);
    const patch: SubscriptionUpdateInput = {};

    if (dto.name !== undefined) {
      this.assertName(dto.name);
      patch.name = dto.name.trim();
    }
    if (dto.category !== undefined) {
      patch.category = this.assertCategory(dto.category);
    }
    if (dto.plan !== undefined) {
      patch.plan = dto.plan === null ? null : dto.plan.trim() || null;
    }
    if (dto.icon_url !== undefined) {
      patch.icon_url =
        dto.icon_url === null ? null : dto.icon_url.trim() || null;
    }
    if (dto.amount !== undefined) {
      this.assertAmount(dto.amount);
      patch.amount = this.round2(dto.amount);
    }
    if (dto.currency !== undefined) {
      patch.currency = this.normalizeCurrency(dto.currency);
    }
    if (dto.alert_days_before !== undefined) {
      this.assertAlertDays(dto.alert_days_before);
      patch.alert_days_before = dto.alert_days_before;
    }
    if (dto.auto_renew !== undefined) {
      patch.auto_renew = dto.auto_renew;
    }
    if (dto.status !== undefined) {
      patch.status = this.assertStatus(dto.status);
    }
    if (dto.notes !== undefined) {
      patch.notes = dto.notes;
    }

    let activationDate = existing.getActivationDate();
    let cycle = existing.getBillingCycle();
    let billingDay = existing.getBillingDay();
    let scheduleChanged = false;

    if (dto.billing_day !== undefined) {
      this.assertBillingDay(dto.billing_day);
      billingDay = dto.billing_day;
      patch.billing_day = billingDay;
      scheduleChanged = true;
    }
    if (dto.billing_cycle !== undefined) {
      cycle = this.assertBillingCycle(dto.billing_cycle);
      patch.billing_cycle = cycle;
      scheduleChanged = true;
    }
    if (dto.activation_date !== undefined) {
      activationDate = parseDateOnly(dto.activation_date);
      patch.activation_date = activationDate;
      scheduleChanged = true;
    }

    if (dto.next_charge_date !== undefined) {
      patch.next_charge_date = parseDateOnly(dto.next_charge_date);
    } else if (scheduleChanged) {
      patch.next_charge_date = computeNextChargeDate(
        activationDate,
        cycle,
        billingDay,
      );
    }

    return this.subscriptionRepository.update(existing.update(patch));
  }

  async markCharged(user_id: string, id: string): Promise<Subscription> {
    const subscription = await this.getById(user_id, id);
    const chargedAt = new Date();
    const nextChargeDate = addBillingCycle(
      subscription.getNextChargeDate(),
      subscription.getBillingCycle(),
      subscription.getBillingDay(),
    );

    return this.subscriptionRepository.update(
      subscription.markCharged(chargedAt, nextChargeDate),
    );
  }

  async softDelete(user_id: string, id: string): Promise<Subscription> {
    const subscription = await this.getById(user_id, id);
    return this.subscriptionRepository.delete(subscription.getId());
  }

  async restore(user_id: string, id: string): Promise<Subscription> {
    const subscription = await this.getById(user_id, id, true);
    return this.subscriptionRepository.restore(subscription.getId());
  }

  async hardDelete(user_id: string, id: string): Promise<void> {
    const subscription = await this.getById(user_id, id, true);
    return this.subscriptionRepository.hardDelete(subscription.getId());
  }

  /**
   * Reutiliza el pipeline de imágenes del backend (validación + `sharp` +
   * storage). La URL devuelta es absoluta y queda lista para `icon_url`.
   */
  async uploadIcon(
    user_id: string,
    file: Express.Multer.File,
  ): Promise<SubscriptionIconResult> {
    if (!file?.buffer?.length) {
      throw new BadRequestException('The image file is required');
    }

    if (!file.mimetype?.match(/^image\/(jpe?g|png|webp|gif)$/i)) {
      throw new BadRequestException(
        'Only image files are allowed (jpg, jpeg, png, webp, gif)',
      );
    }

    if (
      typeof file.size === 'number' &&
      file.size > SUBSCRIPTION_ICON_MAX_BYTES
    ) {
      throw new BadRequestException(
        `The image must be ${
          SUBSCRIPTION_ICON_MAX_BYTES / (1024 * 1024)
        } MB or smaller`,
      );
    }

    let resized;
    try {
      resized = await this.imageProcessor.resize(
        { buffer: file.buffer, originalname: 'subscription-icon' },
        SUBSCRIPTION_ICON_MAX_WIDTH,
        SUBSCRIPTION_ICON_QUALITY,
      );
    } catch {
      throw new BadRequestException('The uploaded file is not a valid image');
    }

    const safeUserId = user_id.replace(/[^a-zA-Z0-9_-]/g, '') || 'unknown';
    const url = await this.fileStorage.uploadFile({
      file: resized.buffer,
      fileName: resized.fileName,
      mimeType: resized.mimeType,
      folder: `subscriptions/${safeUserId}`,
    });

    return { url };
  }

  private assertName(name: string): void {
    if (typeof name !== 'string' || !name.trim()) {
      throw new BadRequestException('name must not be empty');
    }
  }

  private assertCategory(value: string): SubscriptionCategory {
    if (!isSubscriptionCategory(value)) {
      throw new BadRequestException(
        `category must be one of: ${SUBSCRIPTION_CATEGORIES.join(', ')}`,
      );
    }
    return value;
  }

  private assertBillingCycle(value: string): BillingCycle {
    if (!isBillingCycle(value)) {
      throw new BadRequestException(
        'billing_cycle must be one of: weekly, monthly, quarterly, yearly',
      );
    }
    return value;
  }

  private assertStatus(value: string): SubscriptionStatus {
    if (!isSubscriptionStatus(value)) {
      throw new BadRequestException(
        `status must be one of: ${SUBSCRIPTION_STATUSES.join(', ')}`,
      );
    }
    return value;
  }

  private assertAmount(value: number): void {
    if (!Number.isFinite(value) || value < 0) {
      throw new BadRequestException(
        'amount must be a number greater than or equal to 0',
      );
    }
  }

  private assertBillingDay(value?: number | null): void {
    if (value === undefined || value === null) return;
    if (
      !Number.isInteger(value) ||
      value < MIN_BILLING_DAY ||
      value > MAX_BILLING_DAY
    ) {
      throw new BadRequestException(
        `billing_day must be an integer between ${MIN_BILLING_DAY} and ${MAX_BILLING_DAY}`,
      );
    }
  }

  private assertAlertDays(value: number): void {
    if (
      !Number.isInteger(value) ||
      value < MIN_ALERT_DAYS_BEFORE ||
      value > MAX_ALERT_DAYS_BEFORE
    ) {
      throw new BadRequestException(
        `alert_days_before must be an integer between ${MIN_ALERT_DAYS_BEFORE} and ${MAX_ALERT_DAYS_BEFORE}`,
      );
    }
  }

  private normalizeCurrency(value?: string): string {
    const currency = (value ?? DEFAULT_CURRENCY).trim();
    if (!currency || currency.length > MAX_SUBSCRIPTION_CURRENCY_LENGTH) {
      throw new BadRequestException(
        `currency must be a non-empty code of at most ${MAX_SUBSCRIPTION_CURRENCY_LENGTH} characters`,
      );
    }
    return currency;
  }

  private round2(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }
}
