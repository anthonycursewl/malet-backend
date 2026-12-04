import { SharedAccountRepositoryAdapter } from './shared-account.repository.adapter';

describe('SharedAccountRepositoryAdapter', () => {
  let findMany: jest.Mock;
  let repository: SharedAccountRepositoryAdapter;

  beforeEach(() => {
    findMany = jest.fn().mockResolvedValue([]);
    repository = new SharedAccountRepositoryAdapter({
      shared_accounts: { findMany },
    } as any);
  });

  const whereFromLastCall = () => findMany.mock.calls[0][0].where;

  it('lista solo cuentas activas por defecto', async () => {
    await repository.getSharedAccounts({ take: 10, user_id: 'user-1' });

    expect(whereFromLastCall()).toMatchObject({
      user_id: 'user-1',
      deleted_at: null,
    });
  });

  it('lista solo la papelera con onlyDeleted', async () => {
    await repository.getSharedAccounts({
      take: 10,
      user_id: 'user-1',
      onlyDeleted: true,
    });

    expect(whereFromLastCall()).toMatchObject({
      user_id: 'user-1',
      deleted_at: { not: null },
    });
  });

  it('combina búsqueda y papelera sin perder el filtro de usuario', async () => {
    await repository.getSharedAccounts({
      take: 10,
      user_id: 'user-1',
      search: '  ana  ',
      onlyDeleted: true,
    });

    const where = whereFromLastCall();

    expect(where.user_id).toBe('user-1');
    expect(where.deleted_at).toEqual({ not: null });
    expect(where.OR).toEqual(
      expect.arrayContaining([
        { name: { contains: 'ana', mode: 'insensitive' } },
        { account_id: { contains: 'ana', mode: 'insensitive' } },
        { phone_associated: { contains: 'ana', mode: 'insensitive' } },
        { email_associated: { contains: 'ana', mode: 'insensitive' } },
        {
          identification_number: { contains: 'ana', mode: 'insensitive' },
        },
      ]),
    );
  });
});
