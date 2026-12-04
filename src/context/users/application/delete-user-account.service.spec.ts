import { DeleteUserAccountService } from './delete-user-account.service';
import { PrismaService } from 'src/prisma.service';

function createTransactionMock() {
  return {
    user: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    api_tokens: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
    email_verification_token: {
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    taskiti_refresh_tokens: {
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    taskiti_tasks: { deleteMany: jest.fn().mockResolvedValue({ count: 3 }) },
    taskiti_analytics: {
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    client_ops: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    user_modules: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    note_private_shares: {
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    note_links: { deleteMany: jest.fn().mockResolvedValue({ count: 2 }) },
    notes: { deleteMany: jest.fn().mockResolvedValue({ count: 4 }) },
    gym_sessions: { deleteMany: jest.fn().mockResolvedValue({ count: 2 }) },
    gym_routines: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    gym_body_metrics: {
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    gym_exercises: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    shared_accounts: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    store_members: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    store_invites: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    stores: {
      findMany: jest.fn().mockResolvedValue([{ id: 'store-1' }]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    store_receipts: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
    credit_entries: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    accounts: {
      findMany: jest.fn().mockResolvedValue([{ id: 'account-1' }]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      deleteMany: jest.fn(),
    },
    transactions: {
      updateMany: jest.fn().mockResolvedValue({ count: 5 }),
      deleteMany: jest.fn(),
    },
    transaction_tag: {
      findMany: jest.fn().mockResolvedValue([{ id: 'tag-1' }]),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    transaction_tag_assignment: {
      deleteMany: jest.fn().mockResolvedValue({ count: 3 }),
    },
    // Los registros de ventas son retenidos por obligación legal.
    store_sales: { deleteMany: jest.fn() },
  };
}

function createPrismaMock(tx: ReturnType<typeof createTransactionMock>) {
  return {
    user: { findUnique: jest.fn() },
    $transaction: jest.fn(async (callback: (client: unknown) => unknown) =>
      callback(tx),
    ),
  };
}

describe('DeleteUserAccountService', () => {
  it('anonymizes PII, revokes tokens and deletes personal content', async () => {
    const tx = createTransactionMock();
    const prisma = createPrismaMock(tx);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      deleted_at: null,
      avatar_url: 'https://cdn.test/avatars/a.jpg',
      banner_url: null,
      notes: [{ content: '![foto](https://cdn.test/notes/user-1/a.jpg)' }],
    });
    const fileStorage = { deleteFile: jest.fn().mockResolvedValue(undefined) };

    const service = new DeleteUserAccountService(
      prisma as unknown as PrismaService,
      fileStorage as any,
    );

    const result = await service.execute('user-1');

    expect(result).toEqual({ success: true, already_deleted: false });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);

    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'user-1', deleted_at: null },
      data: expect.objectContaining({
        email: expect.stringMatching(/^deleted\+[a-f0-9]{32}@malet\.invalid$/),
        username: expect.stringMatching(/^deleted_[a-f0-9]{32}$/),
        name: 'Cuenta eliminada',
        password: null,
        google_id: null,
        avatar_url: null,
        banner_url: null,
        verified: false,
        verification_type_id: null,
        email_verified: false,
        email_verified_at: null,
        deleted_at: expect.any(Date),
        deletion_requested_at: expect.any(Date),
      }),
    });

    expect(tx.api_tokens.updateMany).toHaveBeenCalledWith({
      where: { user_id: 'user-1', revoked_at: null },
      data: { revoked_at: expect.any(Date) },
    });
    expect(tx.email_verification_token.deleteMany).toHaveBeenCalledWith({
      where: { user_id: 'user-1' },
    });
    expect(tx.taskiti_refresh_tokens.deleteMany).toHaveBeenCalledWith({
      where: { user_id: 'user-1' },
    });

    expect(tx.notes.deleteMany).toHaveBeenCalledWith({
      where: { user_id: 'user-1' },
    });
    expect(tx.gym_sessions.deleteMany).toHaveBeenCalledWith({
      where: { user_id: 'user-1' },
    });
    expect(tx.taskiti_tasks.deleteMany).toHaveBeenCalledWith({
      where: { user_id: 'user-1' },
    });
    expect(tx.shared_accounts.deleteMany).toHaveBeenCalledWith({
      where: { user_id: 'user-1' },
    });

    // Los objetos personales (avatar e imágenes de notas) se limpian del
    // storage después de confirmar la transacción.
    expect(fileStorage.deleteFile).toHaveBeenCalledWith(
      'https://cdn.test/avatars/a.jpg',
    );
    expect(fileStorage.deleteFile).toHaveBeenCalledWith(
      'https://cdn.test/notes/user-1/a.jpg',
    );
  });

  it('keeps financial records and anonymizes their descriptions', async () => {
    const tx = createTransactionMock();
    const prisma = createPrismaMock(tx);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      deleted_at: null,
      avatar_url: null,
      banner_url: null,
      notes: [],
    });
    const fileStorage = { deleteFile: jest.fn().mockResolvedValue(undefined) };

    const service = new DeleteUserAccountService(
      prisma as unknown as PrismaService,
      fileStorage as any,
    );

    await service.execute('user-1');

    // Las filas financieras no se borran.
    expect(tx.accounts.deleteMany).not.toHaveBeenCalled();
    expect(tx.transactions.deleteMany).not.toHaveBeenCalled();
    expect(tx.store_sales.deleteMany).not.toHaveBeenCalled();

    // Pero se eliminan descripciones/contactos que pueden ser PII.
    expect(tx.transactions.updateMany).toHaveBeenCalledWith({
      where: { account_id: { in: ['account-1'] } },
      data: { name: 'Movimiento anonimizado' },
    });
    expect(tx.accounts.updateMany).toHaveBeenCalledWith({
      where: { user_id: 'user-1' },
      data: { name: 'Cuenta anonimizada', icon: null },
    });
    expect(tx.credit_entries.updateMany).toHaveBeenCalledWith({
      where: { user_id: 'user-1' },
      data: { party: null, notes: null },
    });
    expect(tx.store_receipts.updateMany).toHaveBeenCalledWith({
      where: { store_id: { in: ['store-1'] } },
      data: {
        store_phone: null,
        store_email: null,
        store_address: null,
      },
    });
  });

  it('is idempotent when the account was already deleted', async () => {
    const tx = createTransactionMock();
    const prisma = createPrismaMock(tx);
    prisma.user.findUnique
      .mockResolvedValueOnce({
        id: 'user-1',
        deleted_at: null,
        avatar_url: null,
        banner_url: null,
        notes: [],
      })
      .mockResolvedValueOnce({ id: 'user-1', deleted_at: new Date() });
    const fileStorage = { deleteFile: jest.fn().mockResolvedValue(undefined) };

    const service = new DeleteUserAccountService(
      prisma as unknown as PrismaService,
      fileStorage as any,
    );

    const first = await service.execute('user-1');
    const second = await service.execute('user-1');

    expect(first).toEqual({ success: true, already_deleted: false });
    expect(second).toEqual({ success: true, already_deleted: true });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.notes.deleteMany).toHaveBeenCalledTimes(1);
  });

  it('is idempotent if a concurrent request already marked the account', async () => {
    const tx = createTransactionMock();
    tx.user.updateMany.mockResolvedValue({ count: 0 });
    const prisma = createPrismaMock(tx);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      deleted_at: null,
      avatar_url: null,
      banner_url: null,
      notes: [],
    });
    const fileStorage = { deleteFile: jest.fn().mockResolvedValue(undefined) };

    const service = new DeleteUserAccountService(
      prisma as unknown as PrismaService,
      fileStorage as any,
    );

    const result = await service.execute('user-1');

    expect(result).toEqual({ success: true, already_deleted: true });
    expect(tx.notes.deleteMany).not.toHaveBeenCalled();
  });
});
