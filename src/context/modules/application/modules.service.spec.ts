import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, NotFoundException } from '@nestjs/common';

/**
 * The real catalog is currently empty, so the service behaviour is exercised
 * with a synthetic opt-in module. This keeps the enable/disable and feature
 * gate paths covered without depending on a real feature.
 */
jest.mock('../domain/constants', () => {
  const testModule = {
    key: 'test_module',
    name: 'Test module',
    description: 'Module used to exercise the feature gate',
    opt_in: true,
  };

  return {
    MODULE_KEYS: [testModule.key],
    AVAILABLE_MODULES: [testModule],
    findAvailableModule: (key: string) =>
      key === testModule.key ? testModule : undefined,
  };
});

import { ModulesService } from './modules.service';
import {
  USER_MODULE_REPOSITORY_PORT,
  UserModuleRepository,
} from '../domain/ports/out/user-module.repository';
import { UserModule } from '../domain/entities/user-module.entity';
import { ModuleKey } from '../domain/constants';

describe('ModulesService', () => {
  let service: ModulesService;
  let repository: jest.Mocked<UserModuleRepository>;

  beforeEach(async () => {
    repository = {
      findByUserAndKey: jest.fn().mockResolvedValue(null),
      findManyByUser: jest.fn().mockResolvedValue([]),
      save: jest.fn().mockImplementation(async (module: UserModule) => module),
    } as any;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ModulesService,
        { provide: USER_MODULE_REPOSITORY_PORT, useValue: repository },
      ],
    }).compile();

    service = module.get<ModulesService>(ModulesService);
  });

  describe('list', () => {
    it('returns every available module as disabled when the user has no rows', async () => {
      const result = await service.list('user-1');

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        key: 'test_module',
        enabled: false,
      });
    });

    it('reflects the persisted enabled state', async () => {
      repository.findManyByUser.mockResolvedValue([
        UserModule.create({
          user_id: 'user-1',
          module_key: 'test_module',
          enabled: true,
        }),
      ]);

      const result = await service.list('user-1');

      expect(result[0].enabled).toBe(true);
    });
  });

  describe('setEnabled', () => {
    it('creates the row the first time a module is enabled', async () => {
      const status = await service.setEnabled('user-1', 'test_module', true);

      expect(status.enabled).toBe(true);
      const saved = repository.save.mock.calls[0][0];
      expect(saved.getUserId()).toBe('user-1');
      expect(saved.getModuleKey()).toBe('test_module');
      expect(saved.isEnabled()).toBe(true);
    });

    it('disables an already enabled module', async () => {
      repository.findByUserAndKey.mockResolvedValue(
        UserModule.create({
          user_id: 'user-1',
          module_key: 'test_module',
          enabled: true,
        }),
      );

      const status = await service.setEnabled('user-1', 'test_module', false);

      expect(status.enabled).toBe(false);
    });

    it('rejects an unknown module key', async () => {
      await expect(
        service.setEnabled('user-1', 'unknown' as ModuleKey, true),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('assertEnabled', () => {
    it('throws ForbiddenException when the module is off', async () => {
      await expect(
        service.assertEnabled('user-1', 'test_module'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('passes when the module is enabled', async () => {
      repository.findByUserAndKey.mockResolvedValue(
        UserModule.create({
          user_id: 'user-1',
          module_key: 'test_module',
          enabled: true,
        }),
      );

      await expect(
        service.assertEnabled('user-1', 'test_module'),
      ).resolves.toBeUndefined();
    });

    it('rejects an unknown module key', async () => {
      await expect(
        service.assertEnabled('user-1', 'unknown' as ModuleKey),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
