import { ForbiddenException } from '@nestjs/common';
import { LoginWithGoogleService } from './login-with-google.service';

describe('LoginWithGoogleService', () => {
  it('rejects a Google account from a disposable/unknown domain', async () => {
    const googleAuth = {
      validateGoogleToken: jest.fn().mockResolvedValue({
        email: 'x@mailinator.com',
        name: 'X',
        googleId: 'google-1',
      }),
    };
    const userRepository = {
      findByEmail: jest.fn(),
      save: jest.fn(),
    };
    const authService = { generateToken: jest.fn() };
    const service = new LoginWithGoogleService(
      googleAuth as any,
      userRepository as any,
      authService as any,
    );

    await expect(service.execute('id-token')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(userRepository.findByEmail).not.toHaveBeenCalled();
    expect(userRepository.save).not.toHaveBeenCalled();
    expect(authService.generateToken).not.toHaveBeenCalled();
  });

  it('creates a user for an allowed domain', async () => {
    const googleAuth = {
      validateGoogleToken: jest.fn().mockResolvedValue({
        email: 'new.user@gmail.com',
        name: 'New User',
        googleId: 'google-2',
        avatarUrl: 'https://example.com/avatar.png',
      }),
    };
    const userRepository = {
      findByEmail: jest.fn().mockResolvedValue(null),
      save: jest.fn().mockImplementation(async (user) => user),
    };
    const authService = {
      generateToken: jest.fn().mockResolvedValue({ access_token: 'token' }),
    };
    const service = new LoginWithGoogleService(
      googleAuth as any,
      userRepository as any,
      authService as any,
    );

    const result = await service.execute('id-token');

    expect(userRepository.save).toHaveBeenCalledTimes(1);
    expect(result.access_token).toBe('token');
  });
});
