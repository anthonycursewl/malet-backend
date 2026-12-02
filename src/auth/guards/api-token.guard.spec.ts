import {
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTokenGuard } from './api-token.guard';

function contextFor(authorization?: string) {
  const request: any = {
    headers: authorization ? { authorization } : {},
  };

  return {
    request,
    context: {
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => function handler() {},
      getClass: () => class Controller {},
    } as any,
  };
}

describe('ApiTokenGuard', () => {
  let guard: ApiTokenGuard;
  let apiTokens: { validate: jest.Mock };
  let reflector: { getAllAndOverride: jest.Mock };

  beforeEach(() => {
    apiTokens = { validate: jest.fn() };
    reflector = { getAllAndOverride: jest.fn() };
    guard = new ApiTokenGuard(apiTokens as any, reflector as any);
  });

  it('lets JWT requests continue without touching the token service', async () => {
    const { context } = contextFor('Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig');

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(apiTokens.validate).not.toHaveBeenCalled();
  });

  it('rejects an invalid API token', async () => {
    const { context } = contextFor('Bearer mlt_invalid');
    apiTokens.validate.mockResolvedValue(null);

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('denies routes without declared scopes', async () => {
    const { context } = contextFor('Bearer mlt_valid');
    apiTokens.validate.mockResolvedValue({
      id: 'token-1',
      user_id: 'user-1',
      name: 'MCP',
      scopes: ['notes:read'],
      expires_at: null,
    });
    reflector.getAllAndOverride.mockReturnValue(undefined);

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('denies a token that lacks the required scope', async () => {
    const { context } = contextFor('Bearer mlt_valid');
    apiTokens.validate.mockResolvedValue({
      id: 'token-1',
      user_id: 'user-1',
      name: 'MCP',
      scopes: ['notes:read'],
      expires_at: null,
    });
    reflector.getAllAndOverride.mockReturnValue(['transactions:write']);

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('authenticates a token with the required scope', async () => {
    const { context, request } = contextFor('Bearer mlt_valid');
    apiTokens.validate.mockResolvedValue({
      id: 'token-1',
      user_id: 'user-1',
      name: 'MCP',
      scopes: ['notes:read'],
      expires_at: null,
    });
    reflector.getAllAndOverride.mockReturnValue(['notes:read']);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toMatchObject({
      userId: 'user-1',
      authType: 'api_token',
      scopes: ['notes:read'],
      apiTokenId: 'token-1',
    });
  });
});
