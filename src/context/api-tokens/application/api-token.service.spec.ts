import { createHash } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import { ApiTokenService } from './api-token.service';

const hash = (value: string) =>
  createHash('sha256').update(value).digest('hex');

describe('ApiTokenService', () => {
  let service: ApiTokenService;
  let prisma: any;

  const now = new Date('2026-12-02T12:00:00.000Z');

  const row = (overrides: Record<string, unknown> = {}) => ({
    id: 'token-1',
    name: 'MCP',
    token_prefix: 'mlt_abcdefgh',
    scopes: ['notes:read'],
    expires_at: null,
    last_used_at: null,
    revoked_at: null,
    created_at: now,
    ...overrides,
  });

  beforeEach(() => {
    prisma = {
      api_tokens: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        updateMany: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
      },
      user: { findUnique: jest.fn() },
    };

    service = new ApiTokenService(prisma);
  });

  it('stores only the hash and returns the raw token once', async () => {
    prisma.api_tokens.create.mockImplementation(async ({ data }: any) => ({
      ...row(),
      id: data.id,
      name: data.name,
      token_prefix: data.token_prefix,
      scopes: data.scopes,
      expires_at: data.expires_at,
    }));

    const created = await service.create('user-1', {
      name: '  MCP  ',
      scopes: ['notes:read', 'notes:read'],
      expires_in_days: 30,
    });

    const persisted = prisma.api_tokens.create.mock.calls[0][0].data;

    expect(created.token).toMatch(/^mlt_[A-Za-z0-9_-]{43}$/);
    expect(persisted.token_hash).toBe(hash(created.token));
    expect(JSON.stringify(persisted)).not.toContain(created.token);
    expect(persisted.name).toBe('MCP');
    expect(persisted.scopes).toEqual(['notes:read']);
    expect(persisted.expires_at).toBeInstanceOf(Date);
  });

  it('rejects revoked and expired tokens', async () => {
    prisma.api_tokens.findUnique.mockResolvedValue(
      row({ user_id: 'user-1', revoked_at: now }),
    );
    await expect(service.validate('mlt_revoked')).resolves.toBeNull();

    prisma.api_tokens.findUnique.mockResolvedValue(
      row({
        user_id: 'user-1',
        expires_at: new Date('2020-01-01T00:00:00.000Z'),
      }),
    );
    await expect(service.validate('mlt_expired')).resolves.toBeNull();
  });

  it('returns the token scopes for a valid token', async () => {
    prisma.api_tokens.findUnique.mockResolvedValue(
      row({
        user_id: 'user-1',
        scopes: ['notes:read', 'notes:write'],
        last_used_at: now,
      }),
    );

    await expect(service.validate('mlt_valid')).resolves.toEqual({
      id: 'token-1',
      user_id: 'user-1',
      name: 'MCP',
      scopes: ['notes:read', 'notes:write'],
      expires_at: null,
    });
  });

  it('throws when revoking an unknown token', async () => {
    prisma.api_tokens.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.revoke('user-1', 'token-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
