import { UnauthorizedException } from '@nestjs/common';
import { AuthUseCase } from './auth.service';
import { UserRepository } from '../domain/ports/out/user.repository';
import { AuthService } from 'src/shared/infrastructure/services/auth.service';
import { User } from '../domain/entities/user.entity';

describe('AuthUseCase', () => {
  let useCase: AuthUseCase;
  let authService: jest.Mocked<Pick<AuthService, 'validate'>>;
  let userRepository: jest.Mocked<Pick<UserRepository, 'findByEmail'>>;

  const user = User.fromPrimitives({
    id: 'user-1',
    name: 'Test User',
    username: 'testuser',
    email: 'test@example.com',
    password: 'hashed-password',
    created_at: new Date(),
    verified: true,
    verification_type_id: null,
  });

  beforeEach(() => {
    authService = { validate: jest.fn() };
    userRepository = { findByEmail: jest.fn() };
    useCase = new AuthUseCase(
      authService as unknown as AuthService,
      userRepository as unknown as UserRepository,
    );
  });

  it('returns the user for a valid token', async () => {
    authService.validate.mockResolvedValue({
      sub: user.getId(),
      email: user.getEmail(),
      name: user.getName(),
    });
    userRepository.findByEmail.mockResolvedValue(user);

    const result = await useCase.validate('valid-token');

    expect(result).toBe(user);
    expect(userRepository.findByEmail).toHaveBeenCalledWith(user.getEmail());
  });

  it('turns an expired or malformed token into 401', async () => {
    authService.validate.mockRejectedValue(new Error('jwt expired'));

    await expect(useCase.validate('expired-token')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects a payload without email', async () => {
    authService.validate.mockResolvedValue({ sub: 'user-1' } as never);

    await expect(useCase.validate('invalid-payload')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('turns a missing user into 401 instead of a null dereference', async () => {
    authService.validate.mockResolvedValue({
      sub: 'deleted-user',
      email: 'deleted@example.com',
      name: 'Deleted',
    });
    userRepository.findByEmail.mockResolvedValue(null);

    await expect(useCase.validate('old-token')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects a user whose account has been deleted', async () => {
    const deletedUser = User.fromPrimitives({
      id: 'deleted-user',
      name: 'Cuenta eliminada',
      username: 'deleted_user',
      email: 'deleted+abc@malet.invalid',
      created_at: new Date(),
      verified: false,
      deleted_at: new Date(),
    });
    authService.validate.mockResolvedValue({
      sub: deletedUser.getId(),
      email: deletedUser.getEmail(),
      name: deletedUser.getName(),
    });
    userRepository.findByEmail.mockResolvedValue(deletedUser);

    await expect(useCase.validate('old-token')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
