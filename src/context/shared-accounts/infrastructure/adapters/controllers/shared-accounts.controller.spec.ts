import { SharedAccountsController } from './shared-accounts.controller';

describe('SharedAccountsController', () => {
  let getSharedAccountsUseCase: { execute: jest.Mock; findById: jest.Mock };
  let controller: SharedAccountsController;

  beforeEach(() => {
    getSharedAccountsUseCase = {
      execute: jest.fn().mockResolvedValue([]),
      findById: jest.fn(),
    };
    const noop = { execute: jest.fn() };

    controller = new SharedAccountsController(
      noop as any,
      getSharedAccountsUseCase as any,
      noop as any,
      noop as any,
      noop as any,
      noop as any,
    );
  });

  it('mantiene el listado normal cuando no hay status', async () => {
    await controller.getPaginated({ userId: 'user-1' });

    expect(getSharedAccountsUseCase.execute).toHaveBeenCalledWith({
      user_id: 'user-1',
      take: 10,
      cursor: undefined,
      account_id: undefined,
      search: undefined,
      onlyDeleted: false,
    });
  });

  it('usa status=deleted para listar la papelera', async () => {
    await controller.getPaginated(
      { userId: 'user-1' },
      undefined,
      '  ana  ',
      '25',
      'cursor-1',
      'deleted',
    );

    expect(getSharedAccountsUseCase.execute).toHaveBeenCalledWith({
      user_id: 'user-1',
      take: 25,
      cursor: 'cursor-1',
      account_id: undefined,
      search: 'ana',
      onlyDeleted: true,
    });
  });
});
