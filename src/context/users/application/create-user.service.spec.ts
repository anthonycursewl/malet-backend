import { ForbiddenException } from '@nestjs/common';
import { CreateUserService } from './create-user.service';

describe('CreateUserService', () => {
  it('rejects registrations from disposable/unknown domains before creating the user', async () => {
    const userRepository = {
      findByUsername: jest.fn(),
      save: jest.fn(),
    };
    const tokenRepository = { save: jest.fn() };
    const emailService = { sendVerificationEmail: jest.fn() };
    const service = new CreateUserService(
      userRepository as any,
      tokenRepository as any,
      emailService as any,
    );

    await expect(
      service.execute({
        name: 'X',
        username: 'x',
        email: 'x@tempmail.com',
        password: 'Secret123',
      } as any),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(userRepository.findByUsername).not.toHaveBeenCalled();
    expect(userRepository.save).not.toHaveBeenCalled();
  });

  it('allows registrations from the company domain', async () => {
    const created = { getId: () => 'user-1' } as any;
    const userRepository = {
      findByUsername: jest.fn().mockResolvedValue(null),
      save: jest.fn().mockResolvedValue(created),
    };
    const tokenRepository = {
      save: jest.fn().mockResolvedValue(undefined),
    };
    const emailService = {
      sendVerificationEmail: jest.fn().mockResolvedValue({ success: true }),
    };
    const service = new CreateUserService(
      userRepository as any,
      tokenRepository as any,
      emailService as any,
    );

    const result = await service.execute({
      name: 'Dev',
      username: 'dev',
      email: 'dev@breadriuss.com',
      password: 'Secret123',
    } as any);

    expect(result).toBe(created);
    expect(userRepository.save).toHaveBeenCalledTimes(1);
  });
});
