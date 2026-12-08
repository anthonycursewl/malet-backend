import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SubscriptionsService } from './subscriptions.service';
import {
  SUBSCRIPTION_REPOSITORY_PORT,
  SubscriptionRepository,
} from '../domain/ports/out/subscription.repository';
import {
  Subscription,
  SubscriptionPrimitives,
} from '../domain/entities/subscription.entity';
import {
  FILE_STORAGE_PORT,
  FileStoragePort,
} from 'src/shared/infrastructure/file-storage/file-storage.port';
import {
  IMAGE_PROCESSOR_PORT,
  ImageProcessorPort,
} from 'src/shared/infrastructure/image-processing/image-processor.port';

const utc = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month - 1, day));

const iso = (value: Date) => value.toISOString().slice(0, 10);

const makeSubscription = (
  overrides: Partial<SubscriptionPrimitives> = {},
): Subscription =>
  Subscription.fromPrimitives({
    id: '0190a5c8-7abc-7def-8abc-0123456789ab',
    user_id: 'user-1',
    name: 'Netflix',
    category: 'streaming',
    plan: 'Premium',
    icon_url: null,
    amount: 15.99,
    currency: 'USD',
    billing_cycle: 'monthly',
    billing_day: null,
    activation_date: utc(2026, 1, 15),
    next_charge_date: utc(2026, 2, 15),
    auto_renew: true,
    alert_days_before: 3,
    status: 'active',
    notes: null,
    last_charged_at: null,
    created_at: new Date('2026-01-01T10:00:00.000Z'),
    updated_at: new Date('2026-01-01T10:00:00.000Z'),
    deleted_at: null,
    ...overrides,
  });

describe('SubscriptionsService', () => {
  let service: SubscriptionsService;
  let repository: jest.Mocked<SubscriptionRepository>;
  let fileStorage: jest.Mocked<FileStoragePort>;
  let imageProcessor: jest.Mocked<ImageProcessorPort>;

  const makeFile = (
    overrides: Partial<Express.Multer.File> = {},
  ): Express.Multer.File =>
    ({
      fieldname: 'file',
      originalname: 'icon.png',
      mimetype: 'image/png',
      size: 1024,
      buffer: Buffer.from('raw-image'),
      ...overrides,
    }) as Express.Multer.File;

  beforeEach(async () => {
    repository = {
      save: jest.fn().mockImplementation(async (item: Subscription) => item),
      findById: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      findDeleted: jest.fn().mockResolvedValue([]),
      findUpcoming: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockImplementation(async (item: Subscription) => item),
      delete: jest.fn().mockImplementation(async (item: Subscription) => item),
      restore: jest.fn().mockImplementation(async (item: Subscription) => item),
      hardDelete: jest.fn().mockResolvedValue(undefined),
    } as any;

    fileStorage = {
      uploadFile: jest
        .fn()
        .mockResolvedValue('https://cdn.test/subscriptions/user-1/icon.jpg'),
      deleteFile: jest.fn(),
    } as any;

    imageProcessor = {
      resize: jest.fn().mockResolvedValue({
        buffer: Buffer.from('resized'),
        fileName: 'subscription-icon_512.jpg',
        mimeType: 'image/jpeg',
      }),
    } as any;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SubscriptionsService,
        { provide: SUBSCRIPTION_REPOSITORY_PORT, useValue: repository },
        { provide: FILE_STORAGE_PORT, useValue: fileStorage },
        { provide: IMAGE_PROCESSOR_PORT, useValue: imageProcessor },
      ],
    }).compile();

    service = module.get(SubscriptionsService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('create', () => {
    it('computes the next charge from activation + cycle', async () => {
      const created = await service.create('user-1', {
        name: 'Spotify',
        category: 'music',
        amount: 9.99,
        currency: 'USD',
        billing_cycle: 'monthly',
        activation_date: '2026-01-15',
      });

      expect(repository.save).toHaveBeenCalledTimes(1);
      expect(iso(created.getNextChargeDate())).toBe('2026-02-15');
      expect(created.getStatus()).toBe('active');
      expect(created.isAutoRenew()).toBe(true);
      expect(created.toPrimitives().alert_days_before).toBe(3);
      expect(created.getAmount()).toBe(9.99);
      expect(created.getUserId()).toBe('user-1');
    });

    it('uses billing_day for monthly plans', async () => {
      const created = await service.create('user-1', {
        name: 'Gym',
        category: 'gym',
        billing_cycle: 'monthly',
        billing_day: 15,
        activation_date: '2026-01-20',
      });

      expect(iso(created.getNextChargeDate())).toBe('2026-02-15');
    });

    it('keeps the billing day in the same month when activation is earlier', async () => {
      const created = await service.create('user-1', {
        name: 'Gym',
        category: 'gym',
        billing_cycle: 'monthly',
        billing_day: 15,
        activation_date: '2026-01-05',
      });

      expect(iso(created.getNextChargeDate())).toBe('2026-01-15');
    });

    it('respects an explicit next_charge_date', async () => {
      const created = await service.create('user-1', {
        name: 'Adobe',
        category: 'software',
        billing_cycle: 'yearly',
        activation_date: '2026-01-01',
        next_charge_date: '2026-03-01',
      });

      expect(iso(created.getNextChargeDate())).toBe('2026-03-01');
    });

    it('defaults amount, currency, renewal, alert and status', async () => {
      const created = await service.create('user-1', {
        name: 'Cloud',
        category: 'cloud',
        billing_cycle: 'weekly',
        activation_date: '2026-01-01',
      });

      expect(created.getAmount()).toBe(0);
      expect(created.toPrimitives().currency).toBe('USD');
      expect(created.isAutoRenew()).toBe(true);
      expect(created.toPrimitives().alert_days_before).toBe(3);
      expect(created.getStatus()).toBe('active');
      expect(iso(created.getNextChargeDate())).toBe('2026-01-08');
    });

    it.each([
      ['category', { category: 'gaming' }],
      ['billing_cycle', { billing_cycle: 'daily' }],
      ['status', { status: 'expired' }],
      ['amount', { amount: -1 }],
      ['alert_days_before', { alert_days_before: 31 }],
      ['billing_day', { billing_day: 0 }],
      ['activation_date', { activation_date: '2026-02-30' }],
    ])('rejects an invalid %s', async (_field, override) => {
      await expect(
        service.create('user-1', {
          name: 'X',
          category: 'other',
          billing_cycle: 'monthly',
          activation_date: '2026-01-01',
          ...override,
        } as any),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.save).not.toHaveBeenCalled();
    });
  });

  describe('list', () => {
    it('defaults to active subscriptions', async () => {
      await service.list('user-1');

      expect(repository.findMany).toHaveBeenCalledWith({
        user_id: 'user-1',
        status: 'active',
      });
    });

    it('lists every status when filter is all', async () => {
      await service.list('user-1', 'all');

      expect(repository.findMany).toHaveBeenCalledWith({
        user_id: 'user-1',
        status: undefined,
      });
    });

    it('passes an explicit status', async () => {
      await service.list('user-1', 'paused');

      expect(repository.findMany).toHaveBeenCalledWith({
        user_id: 'user-1',
        status: 'paused',
      });
    });

    it('rejects an unknown status', async () => {
      await expect(
        service.list('user-1', 'expired' as any),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.findMany).not.toHaveBeenCalled();
    });
  });

  describe('listDeleted', () => {
    it('reads soft-deleted subscriptions for the user', async () => {
      const deleted = makeSubscription({
        deleted_at: new Date('2026-06-01T00:00:00.000Z'),
      });
      repository.findDeleted.mockResolvedValue([deleted]);

      const result = await service.listDeleted('user-1');

      expect(repository.findDeleted).toHaveBeenCalledWith('user-1');
      expect(result).toEqual([deleted]);
    });
  });

  describe('upcoming', () => {
    it('queries the inclusive window and computes days_until', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-05T15:30:00.000Z'));
      const soon = makeSubscription({
        next_charge_date: utc(2026, 12, 8),
      });
      repository.findUpcoming.mockResolvedValue([soon]);

      const result = await service.upcoming('user-1', 7);

      expect(repository.findUpcoming).toHaveBeenCalledWith({
        user_id: 'user-1',
        from: utc(2026, 12, 5),
        to: utc(2026, 12, 12),
      });
      expect(result).toHaveLength(1);
      expect(result[0].days_until).toBe(3);
    });

    it('defaults to 7 days', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-05T00:00:00.000Z'));

      await service.upcoming('user-1');

      expect(repository.findUpcoming).toHaveBeenCalledWith(
        expect.objectContaining({ to: utc(2026, 12, 12) }),
      );
    });

    it('rejects invalid day windows', async () => {
      await expect(service.upcoming('user-1', -1)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(service.upcoming('user-1', 366)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(repository.findUpcoming).not.toHaveBeenCalled();
    });
  });

  describe('markCharged', () => {
    it('sets last_charged_at and advances one monthly cycle', async () => {
      const subscription = makeSubscription({
        next_charge_date: utc(2026, 1, 15),
      });
      repository.findById.mockResolvedValue(subscription);

      const result = await service.markCharged('user-1', subscription.getId());

      expect(result.toPrimitives().last_charged_at).toBeInstanceOf(Date);
      expect(iso(result.getNextChargeDate())).toBe('2026-02-15');
      expect(repository.update).toHaveBeenCalledWith(result);
    });

    it('clamps end-of-month dates', async () => {
      const subscription = makeSubscription({
        billing_day: 31,
        next_charge_date: utc(2026, 1, 31),
      });
      repository.findById.mockResolvedValue(subscription);

      const result = await service.markCharged('user-1', subscription.getId());

      expect(iso(result.getNextChargeDate())).toBe('2026-02-28');
    });

    it('advances weekly plans by seven days', async () => {
      const subscription = makeSubscription({
        billing_cycle: 'weekly',
        billing_day: null,
        next_charge_date: utc(2026, 12, 29),
      });
      repository.findById.mockResolvedValue(subscription);

      const result = await service.markCharged('user-1', subscription.getId());

      expect(iso(result.getNextChargeDate())).toBe('2027-01-05');
    });

    it('does not touch another user subscription', async () => {
      repository.findById.mockResolvedValue(null);

      await expect(
        service.markCharged('intruder', 'someone-elses-id'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.update).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('updates only the provided fields', async () => {
      const subscription = makeSubscription();
      repository.findById.mockResolvedValue(subscription);

      const result = await service.update('user-1', subscription.getId(), {
        amount: 19.99,
        plan: '  Ultra ',
      });

      expect(result.getAmount()).toBe(19.99);
      expect(result.toPrimitives().plan).toBe('Ultra');
      expect(iso(result.getNextChargeDate())).toBe('2026-02-15');
    });

    it('recomputes next_charge_date when activation changes', async () => {
      const subscription = makeSubscription();
      repository.findById.mockResolvedValue(subscription);

      const result = await service.update('user-1', subscription.getId(), {
        activation_date: '2026-03-10',
      });

      expect(iso(result.getNextChargeDate())).toBe('2026-04-10');
    });

    it('recomputes next_charge_date when the monthly billing day changes', async () => {
      const subscription = makeSubscription({
        activation_date: utc(2026, 1, 5),
      });
      repository.findById.mockResolvedValue(subscription);

      const result = await service.update('user-1', subscription.getId(), {
        billing_day: 20,
      });

      expect(iso(result.getNextChargeDate())).toBe('2026-01-20');
    });

    it('lets an explicit next_charge_date win over recalculation', async () => {
      const subscription = makeSubscription();
      repository.findById.mockResolvedValue(subscription);

      const result = await service.update('user-1', subscription.getId(), {
        activation_date: '2026-03-10',
        next_charge_date: '2026-05-01',
      });

      expect(iso(result.getNextChargeDate())).toBe('2026-05-01');
    });

    it('allows clearing nullable fields', async () => {
      const subscription = makeSubscription();
      repository.findById.mockResolvedValue(subscription);

      const result = await service.update('user-1', subscription.getId(), {
        plan: null,
        icon_url: null,
        billing_day: null,
        notes: null,
      });

      expect(result.toPrimitives()).toEqual(
        expect.objectContaining({
          plan: null,
          icon_url: null,
          billing_day: null,
          notes: null,
        }),
      );
    });

    it('does not touch another user subscription', async () => {
      repository.findById.mockResolvedValue(null);

      await expect(
        service.update('intruder', 'someone-elses-id', { amount: 1 }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.update).not.toHaveBeenCalled();
    });
  });

  describe('soft / hard delete and restore', () => {
    it('soft-deletes an owned subscription', async () => {
      const subscription = makeSubscription();
      repository.findById.mockResolvedValue(subscription);

      await service.softDelete('user-1', subscription.getId());

      expect(repository.findById).toHaveBeenCalledWith(
        'user-1',
        subscription.getId(),
        false,
      );
      expect(repository.delete).toHaveBeenCalledWith(subscription.getId());
    });

    it('restores a deleted subscription and allows finding it', async () => {
      const subscription = makeSubscription({
        deleted_at: new Date('2026-06-01T00:00:00.000Z'),
      });
      repository.findById.mockResolvedValue(subscription);

      await service.restore('user-1', subscription.getId());

      expect(repository.findById).toHaveBeenCalledWith(
        'user-1',
        subscription.getId(),
        true,
      );
      expect(repository.restore).toHaveBeenCalledWith(subscription.getId());
    });

    it('hard-deletes an owned subscription', async () => {
      const subscription = makeSubscription();
      repository.findById.mockResolvedValue(subscription);

      await service.hardDelete('user-1', subscription.getId());

      expect(repository.findById).toHaveBeenCalledWith(
        'user-1',
        subscription.getId(),
        true,
      );
      expect(repository.hardDelete).toHaveBeenCalledWith(subscription.getId());
    });

    it('returns 404 for foreign ids on delete/restore/hard', async () => {
      repository.findById.mockResolvedValue(null);

      await expect(
        service.softDelete('intruder', 'foreign'),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.restore('intruder', 'foreign'),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.hardDelete('intruder', 'foreign'),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(repository.delete).not.toHaveBeenCalled();
      expect(repository.restore).not.toHaveBeenCalled();
      expect(repository.hardDelete).not.toHaveBeenCalled();
    });
  });

  describe('uploadIcon', () => {
    it('reencodes and uploads the icon under the user folder', async () => {
      const result = await service.uploadIcon('user-1', makeFile());

      expect(imageProcessor.resize).toHaveBeenCalledWith(
        { buffer: expect.any(Buffer), originalname: 'subscription-icon' },
        512,
        82,
      );
      expect(fileStorage.uploadFile).toHaveBeenCalledWith({
        file: expect.any(Buffer),
        fileName: 'subscription-icon_512.jpg',
        mimeType: 'image/jpeg',
        folder: 'subscriptions/user-1',
      });
      expect(result).toEqual({
        url: 'https://cdn.test/subscriptions/user-1/icon.jpg',
      });
    });

    it('rejects a missing file', async () => {
      await expect(
        service.uploadIcon('user-1', undefined as any),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects non-image mime types and oversized files', async () => {
      await expect(
        service.uploadIcon('user-1', makeFile({ mimetype: 'application/pdf' })),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        service.uploadIcon('user-1', makeFile({ size: 5 * 1024 * 1024 + 1 })),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(imageProcessor.resize).not.toHaveBeenCalled();
    });

    it('rejects files that sharp cannot decode', async () => {
      imageProcessor.resize.mockRejectedValue(new Error('invalid image'));

      await expect(
        service.uploadIcon('user-1', makeFile()),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(fileStorage.uploadFile).not.toHaveBeenCalled();
    });
  });
});
