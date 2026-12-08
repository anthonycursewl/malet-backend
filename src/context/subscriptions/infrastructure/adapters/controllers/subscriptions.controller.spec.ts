import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { SubscriptionsController } from './subscriptions.controller';
import {
  SUBSCRIPTIONS_USECASE,
  SubscriptionsUseCase,
} from '../../../domain/ports/in/subscriptions.usecase';
import {
  Subscription,
  SubscriptionPrimitives,
} from '../../../domain/entities/subscription.entity';

const utc = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month - 1, day));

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

describe('SubscriptionsController', () => {
  let controller: SubscriptionsController;
  let useCase: jest.Mocked<SubscriptionsUseCase>;

  const makeFile = (): Express.Multer.File =>
    ({
      fieldname: 'file',
      originalname: 'icon.png',
      mimetype: 'image/png',
      size: 1024,
      buffer: Buffer.from('raw-image'),
    }) as Express.Multer.File;

  beforeEach(async () => {
    useCase = {
      create: jest.fn(),
      list: jest.fn(),
      listDeleted: jest.fn(),
      upcoming: jest.fn(),
      getById: jest.fn(),
      update: jest.fn(),
      markCharged: jest.fn(),
      softDelete: jest.fn(),
      restore: jest.fn(),
      hardDelete: jest.fn(),
      uploadIcon: jest.fn(),
    } as any;

    const module: TestingModule = await Test.createTestingModule({
      controllers: [SubscriptionsController],
      providers: [{ provide: SUBSCRIPTIONS_USECASE, useValue: useCase }],
    }).compile();

    controller = module.get(SubscriptionsController);
  });

  it('lists subscriptions with date-only fields and numeric amount', async () => {
    useCase.list.mockResolvedValue([makeSubscription()]);

    const result = await controller.list({ userId: 'user-1' }, {});

    expect(useCase.list).toHaveBeenCalledWith('user-1', undefined);
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toEqual(
      expect.objectContaining({
        id: '0190a5c8-7abc-7def-8abc-0123456789ab',
        amount: 15.99,
        activation_date: '2026-01-15',
        next_charge_date: '2026-02-15',
        created_at: '2026-01-01T10:00:00.000Z',
      }),
    );
    expect(typeof result.data[0].amount).toBe('number');
  });

  it('passes the status filter through', async () => {
    useCase.list.mockResolvedValue([]);

    await controller.list({ userId: 'user-1' }, { status: 'all' });

    expect(useCase.list).toHaveBeenCalledWith('user-1', 'all');
  });

  it('lists soft-deleted subscriptions in the trash', async () => {
    useCase.listDeleted.mockResolvedValue([
      makeSubscription({
        deleted_at: new Date('2026-06-01T00:00:00.000Z'),
      }),
    ]);

    const result = await controller.trash({ userId: 'user-1' });

    expect(useCase.listDeleted).toHaveBeenCalledWith('user-1');
    expect(result.data[0]).toEqual(
      expect.objectContaining({
        id: '0190a5c8-7abc-7def-8abc-0123456789ab',
        deleted_at: '2026-06-01T00:00:00.000Z',
      }),
    );
  });

  it('returns a single subscription by id', async () => {
    useCase.getById.mockResolvedValue(makeSubscription());

    const result = await controller.detail(
      { userId: 'user-1' },
      '0190a5c8-7abc-7def-8abc-0123456789ab',
    );

    expect(useCase.getById).toHaveBeenCalledWith(
      'user-1',
      '0190a5c8-7abc-7def-8abc-0123456789ab',
    );
    expect(result).toEqual(
      expect.objectContaining({
        activation_date: '2026-01-15',
        next_charge_date: '2026-02-15',
      }),
    );
  });

  it('returns upcoming subscriptions with days_until', async () => {
    useCase.upcoming.mockResolvedValue([
      { subscription: makeSubscription(), days_until: 3 },
    ]);

    const result = await controller.upcoming({ userId: 'user-1' }, {});

    expect(useCase.upcoming).toHaveBeenCalledWith('user-1', 7);
    expect(result.data[0]).toEqual(
      expect.objectContaining({
        next_charge_date: '2026-02-15',
        days_until: 3,
      }),
    );
  });

  it('delegates creation and serializes the result', async () => {
    useCase.create.mockResolvedValue(makeSubscription());

    const dto = {
      name: 'Netflix',
      category: 'streaming' as const,
      billing_cycle: 'monthly' as const,
      activation_date: '2026-01-15',
    };
    const result = await controller.create({ userId: 'user-1' }, dto);

    expect(useCase.create).toHaveBeenCalledWith('user-1', dto);
    expect(result.next_charge_date).toBe('2026-02-15');
  });

  it('delegates updates and charged marks', async () => {
    useCase.update.mockResolvedValue(makeSubscription({ amount: 19.99 }));
    useCase.markCharged.mockResolvedValue(
      makeSubscription({ next_charge_date: utc(2026, 3, 15) }),
    );

    const updated = await controller.update({ userId: 'user-1' }, 'sub-1', {
      amount: 19.99,
    });
    const charged = await controller.markCharged({ userId: 'user-1' }, 'sub-1');

    expect(useCase.update).toHaveBeenCalledWith('user-1', 'sub-1', {
      amount: 19.99,
    });
    expect(updated.amount).toBe(19.99);
    expect(useCase.markCharged).toHaveBeenCalledWith('user-1', 'sub-1');
    expect(charged.next_charge_date).toBe('2026-03-15');
  });

  it('delegates soft delete, restore and hard delete', async () => {
    const deleted = makeSubscription({
      deleted_at: new Date('2026-06-01T00:00:00.000Z'),
    });
    useCase.softDelete.mockResolvedValue(deleted);
    useCase.restore.mockResolvedValue(makeSubscription());
    useCase.hardDelete.mockResolvedValue(undefined);

    const soft = await controller.softDelete({ userId: 'user-1' }, 'sub-1');
    const restored = await controller.restore({ userId: 'user-1' }, 'sub-1');
    const hard = await controller.hardDelete({ userId: 'user-1' }, 'sub-1');

    expect(useCase.softDelete).toHaveBeenCalledWith('user-1', 'sub-1');
    expect(soft.deleted_at).toBe('2026-06-01T00:00:00.000Z');
    expect(useCase.restore).toHaveBeenCalledWith('user-1', 'sub-1');
    expect(restored.deleted_at).toBeNull();
    expect(useCase.hardDelete).toHaveBeenCalledWith('user-1', 'sub-1');
    expect(hard).toEqual({ success: true });
  });

  it('delegates the icon upload and returns the storage url', async () => {
    useCase.uploadIcon.mockResolvedValue({
      url: 'https://cdn.test/subscriptions/user-1/icon.jpg',
    });

    const file = makeFile();
    const result = await controller.uploadIcon({ userId: 'user-1' }, file);

    expect(useCase.uploadIcon).toHaveBeenCalledWith('user-1', file);
    expect(result).toEqual({
      url: 'https://cdn.test/subscriptions/user-1/icon.jpg',
    });
  });

  it('rejects the icon upload when the multipart file is missing', async () => {
    await expect(
      controller.uploadIcon({ userId: 'user-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(useCase.uploadIcon).not.toHaveBeenCalled();
  });
});
