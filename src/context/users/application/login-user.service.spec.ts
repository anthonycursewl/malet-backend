import { ForbiddenException } from '@nestjs/common';
import { LoginUserService } from './login-user.service';

describe('LoginUserService', () => {
  const user = { getId: () => 'user-1' } as any;
  let userRepository: any;
  let authService: any;
  let service: LoginUserService;

  beforeEach(() => {
    userRepository = { login: jest.fn().mockResolvedValue(user) };
    authService = {
      generateToken: jest.fn().mockResolvedValue({ access_token: 'token' }),
    };
    service = new LoginUserService(userRepository, authService);
  });

  it('rejects disposable/unknown domains before checking credentials', async () => {
    await expect(
      service.execute({ email: 'x@mailinator.com', password: 'Secret123' }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(userRepository.login).not.toHaveBeenCalled();
    expect(authService.generateToken).not.toHaveBeenCalled();
  });

  it('logs in with an allowed provider domain', async () => {
    const result = await service.execute({
      email: 'user@gmail.com',
      password: 'Secret123',
    });

    expect(result.access_token).toBe('token');
    expect(userRepository.login).toHaveBeenCalledWith({
      email: 'user@gmail.com',
      password: 'Secret123',
    });
  });

  it('allows the company domain and its subdomains', async () => {
    await service.execute({
      email: 'dev@team.breadriuss.com',
      password: 'Secret123',
    });

    expect(userRepository.login).toHaveBeenCalled();
  });
});
