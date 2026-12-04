import { randomUUID } from 'node:crypto';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma.service';
import {
  API_TOKEN_LAST_USED_THROTTLE_MS,
  generateApiToken,
  hashApiToken,
} from '../domain/api-token';
import { ApiScope, normalizeScopes } from '../domain/api-scopes';
import { CreateApiTokenDto } from './dtos/create-api-token.dto';

export type ApiTokenMetadata = {
  id: string;
  name: string;
  token_prefix: string;
  scopes: ApiScope[];
  expires_at: Date | null;
  last_used_at: Date | null;
  revoked_at: Date | null;
  created_at: Date;
};

export type CreatedApiToken = ApiTokenMetadata & {
  /** Solo se devuelve en la respuesta de creación. */
  token: string;
};

export type ValidatedApiToken = {
  id: string;
  user_id: string;
  name: string;
  scopes: ApiScope[];
  expires_at: Date | null;
};

const TOKEN_SELECT = {
  id: true,
  name: true,
  token_prefix: true,
  scopes: true,
  expires_at: true,
  last_used_at: true,
  revoked_at: true,
  created_at: true,
} as const;

function toMetadata(row: {
  id: string;
  name: string;
  token_prefix: string;
  scopes: string[];
  expires_at: Date | null;
  last_used_at: Date | null;
  revoked_at: Date | null;
  created_at: Date;
}): ApiTokenMetadata {
  return {
    ...row,
    scopes: normalizeScopes(row.scopes),
  };
}

@Injectable()
export class ApiTokenService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<ApiTokenMetadata[]> {
    const rows = await this.prisma.api_tokens.findMany({
      where: { user_id: userId },
      orderBy: { created_at: 'desc' },
      select: TOKEN_SELECT,
    });
    return rows.map(toMetadata);
  }

  async create(
    userId: string,
    dto: CreateApiTokenDto,
  ): Promise<CreatedApiToken> {
    const generated = generateApiToken();
    const scopes = normalizeScopes(dto.scopes);
    const expiresAt = dto.expires_in_days
      ? new Date(Date.now() + dto.expires_in_days * 24 * 60 * 60 * 1000)
      : null;

    const row = await this.prisma.api_tokens.create({
      data: {
        id: randomUUID(),
        user_id: userId,
        name: dto.name.trim(),
        token_hash: generated.hash,
        token_prefix: generated.prefix,
        scopes,
        expires_at: expiresAt,
      },
      select: TOKEN_SELECT,
    });

    return { ...toMetadata(row), token: generated.token };
  }

  async revoke(userId: string, id: string): Promise<ApiTokenMetadata> {
    const result = await this.prisma.api_tokens.updateMany({
      where: { id, user_id: userId, revoked_at: null },
      data: { revoked_at: new Date() },
    });

    if (result.count === 0) {
      throw new NotFoundException('Token not found');
    }

    const row = await this.prisma.api_tokens.findFirst({
      where: { id, user_id: userId },
      select: TOKEN_SELECT,
    });
    if (!row) throw new NotFoundException('Token not found');
    return toMetadata(row);
  }

  /**
   * Valida un token opaco. Devuelve `null` si no existe, está revocado o
   * expiró; el guard lo convierte en 401.
   */
  async validate(rawToken: string): Promise<ValidatedApiToken | null> {
    const hash = hashApiToken(rawToken);
    const row = await this.prisma.api_tokens.findUnique({
      where: { token_hash: hash },
      select: {
        id: true,
        user_id: true,
        name: true,
        scopes: true,
        expires_at: true,
        last_used_at: true,
        revoked_at: true,
        user: { select: { deleted_at: true } },
      },
    });

    if (!row || row.revoked_at || row.user?.deleted_at) return null;
    if (row.expires_at && row.expires_at.getTime() <= Date.now()) return null;

    void this.touchLastUsed(row.id, row.last_used_at);

    return {
      id: row.id,
      user_id: row.user_id,
      name: row.name,
      scopes: normalizeScopes(row.scopes),
      expires_at: row.expires_at,
    };
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deleted_at: null },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        avatar_url: true,
      },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  private async touchLastUsed(
    id: string,
    lastUsedAt: Date | null,
  ): Promise<void> {
    if (
      lastUsedAt &&
      Date.now() - lastUsedAt.getTime() < API_TOKEN_LAST_USED_THROTTLE_MS
    ) {
      return;
    }

    try {
      await this.prisma.api_tokens.update({
        where: { id },
        data: { last_used_at: new Date() },
      });
    } catch {
      // Un fallo al registrar el uso no debe invalidar el token.
    }
  }
}
