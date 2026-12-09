import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ai_conversations } from '@prisma/client';
import { PrismaService } from 'src/prisma.service';
import type { AiConversationRecord } from 'src/context/ai/domain/conversation';
import type {
  AiConversationRepository,
  CreateAiConversationInput,
  ListAiConversationsInput,
  UpdateAiConversationInput,
} from 'src/context/ai/domain/ports/out/ai-conversation.repository';

@Injectable()
export class AiConversationRepositoryAdapter implements AiConversationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    input: CreateAiConversationInput,
  ): Promise<AiConversationRecord> {
    const row = await this.prisma.ai_conversations.create({
      data: {
        user_id: input.userId,
        title: input.title,
        provider_config_id: input.providerConfigId,
        model: input.model,
      },
    });
    return this.toDomain(row);
  }

  async get(userId: string, id: string): Promise<AiConversationRecord | null> {
    const row = await this.prisma.ai_conversations.findFirst({
      where: { id, user_id: userId },
    });
    return row ? this.toDomain(row) : null;
  }

  async list(
    userId: string,
    input: ListAiConversationsInput = {},
  ): Promise<AiConversationRecord[]> {
    const rows = await this.prisma.ai_conversations.findMany({
      where: {
        user_id: userId,
        ...(input.includeArchived ? {} : { archived_at: null }),
      },
      orderBy: [
        { last_message_at: { sort: 'desc', nulls: 'last' } },
        { updated_at: 'desc' },
      ],
      take: input.limit ?? 100,
    });
    return rows.map((row) => this.toDomain(row));
  }

  async update(
    userId: string,
    id: string,
    patch: UpdateAiConversationInput,
  ): Promise<AiConversationRecord | null> {
    const data: Prisma.ai_conversationsUpdateManyMutationInput = {};
    if (patch.title !== undefined) data.title = patch.title;
    if (patch.providerConfigId !== undefined) {
      data.provider_config_id = patch.providerConfigId;
    }
    if (patch.model !== undefined) data.model = patch.model;
    if (patch.lastMessageAt !== undefined) {
      data.last_message_at = patch.lastMessageAt;
    }
    if (patch.archivedAt !== undefined) data.archived_at = patch.archivedAt;

    const result = await this.prisma.ai_conversations.updateMany({
      where: { id, user_id: userId },
      data,
    });
    if (result.count === 0) return null;

    const row = await this.prisma.ai_conversations.findUnique({
      where: { id },
    });
    return row ? this.toDomain(row) : null;
  }

  async delete(userId: string, id: string): Promise<boolean> {
    const result = await this.prisma.ai_conversations.deleteMany({
      where: { id, user_id: userId },
    });
    return result.count > 0;
  }

  private toDomain(row: ai_conversations): AiConversationRecord {
    return {
      id: row.id,
      userId: row.user_id,
      title: row.title,
      providerConfigId: row.provider_config_id,
      model: row.model,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      lastMessageAt: row.last_message_at,
      archivedAt: row.archived_at,
    };
  }
}
