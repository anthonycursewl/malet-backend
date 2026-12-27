import { Injectable } from '@nestjs/common';
import type { ai_provider_configs } from '@prisma/client';
import { PrismaService } from 'src/prisma.service';
import type {
  AiApiFormat,
  AiProviderConfig,
  AiProviderConfigWithSecret,
  AiProviderKind,
} from 'src/context/ai/domain/types';
import type {
  AiProviderConfigRepository,
  CreateAiProviderConfigInput,
  UpdateAiProviderConfigInput,
} from 'src/context/ai/domain/ports/out/ai-provider-config.repository';

@Injectable()
export class AiProviderConfigRepositoryAdapter implements AiProviderConfigRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<AiProviderConfig[]> {
    const rows = await this.prisma.ai_provider_configs.findMany({
      where: { user_id: userId, deleted_at: null },
      orderBy: [{ is_default: 'desc' }, { created_at: 'desc' }],
    });
    return rows.map((row) => this.toDomain(row));
  }

  async get(
    userId: string,
    id: string,
  ): Promise<AiProviderConfigWithSecret | null> {
    const row = await this.prisma.ai_provider_configs.findFirst({
      where: { id, user_id: userId, deleted_at: null },
    });
    return row ? this.toDomainWithSecret(row) : null;
  }

  async create(
    input: CreateAiProviderConfigInput,
  ): Promise<AiProviderConfigWithSecret> {
    const row = await this.prisma.$transaction(async (tx) => {
      if (input.isDefault) {
        await tx.ai_provider_configs.updateMany({
          where: { user_id: input.userId, deleted_at: null },
          data: { is_default: false },
        });
      }

      return tx.ai_provider_configs.create({
        data: {
          user_id: input.userId,
          provider: input.provider,
          api_format: input.format,
          label: input.label,
          model: input.model,
          base_url: input.baseUrl,
          api_key_ciphertext: input.secret.ciphertext,
          api_key_iv: input.secret.iv,
          api_key_tag: input.secret.tag,
          api_key_last4: input.secret.last4,
          is_default: input.isDefault,
        },
      });
    });

    return this.toDomainWithSecret(row);
  }

  async update(
    userId: string,
    id: string,
    input: UpdateAiProviderConfigInput,
  ): Promise<AiProviderConfigWithSecret> {
    const row = await this.prisma.$transaction(async (tx) => {
      if (input.isDefault) {
        await tx.ai_provider_configs.updateMany({
          where: { user_id: userId, deleted_at: null, NOT: { id } },
          data: { is_default: false },
        });
      }

      return tx.ai_provider_configs.update({
        where: { id, user_id: userId, deleted_at: null },
        data: {
          ...(input.label !== undefined ? { label: input.label } : {}),
          ...(input.format !== undefined ? { api_format: input.format } : {}),
          ...(input.model !== undefined ? { model: input.model } : {}),
          ...(input.baseUrl !== undefined ? { base_url: input.baseUrl } : {}),
          ...(input.isDefault !== undefined
            ? { is_default: input.isDefault }
            : {}),
          ...(input.secret
            ? {
                api_key_ciphertext: input.secret.ciphertext,
                api_key_iv: input.secret.iv,
                api_key_tag: input.secret.tag,
                api_key_last4: input.secret.last4,
              }
            : {}),
        },
      });
    });

    return this.toDomainWithSecret(row);
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.prisma.ai_provider_configs.updateMany({
      where: { id, user_id: userId, deleted_at: null },
      data: { deleted_at: new Date(), is_default: false },
    });
  }

  async setDefault(userId: string, id: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.ai_provider_configs.updateMany({
        where: { user_id: userId, deleted_at: null },
        data: { is_default: false },
      }),
      this.prisma.ai_provider_configs.updateMany({
        where: { id, user_id: userId, deleted_at: null },
        data: { is_default: true },
      }),
    ]);
  }

  private toDomain(row: ai_provider_configs): AiProviderConfig {
    return {
      id: row.id,
      userId: row.user_id,
      provider: row.provider as AiProviderKind,
      format: row.api_format as AiApiFormat,
      label: row.label,
      model: row.model,
      baseUrl: row.base_url,
      isDefault: row.is_default,
      apiKeyLast4: row.api_key_last4,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private toDomainWithSecret(
    row: ai_provider_configs,
  ): AiProviderConfigWithSecret {
    return {
      ...this.toDomain(row),
      secret: {
        ciphertext: row.api_key_ciphertext,
        iv: row.api_key_iv,
        tag: row.api_key_tag,
        last4: row.api_key_last4,
      },
    };
  }
}
