import { Inject, Injectable } from '@nestjs/common';
import { AiError } from 'src/context/ai/domain/errors';
import {
  DEFAULT_CONVERSATION_TITLE,
  type AiConversationRecord,
} from 'src/context/ai/domain/conversation';
import {
  toAiRunMessageView,
  toAiRunStateView,
} from 'src/context/ai/application/ai-run-view';
import {
  AI_CONVERSATION_REPOSITORY,
  type AiConversationRepository,
} from 'src/context/ai/domain/ports/out/ai-conversation.repository';
import {
  AI_RUN_REPOSITORY,
  type AiRunRepository,
} from 'src/context/ai/domain/ports/out/ai-run.repository';
import {
  AI_RUN_MESSAGE_REPOSITORY,
  type AiRunMessageRepository,
} from 'src/context/ai/domain/ports/out/ai-run-message.repository';
import type {
  AiConversationDetail,
  AiConversationView,
  AiConversationsUseCase,
  CreateAiConversationCommand,
  ListAiConversationsQuery,
  UpdateAiConversationCommand,
} from 'src/context/ai/domain/ports/in/ai-conversations.usecase';

const MAX_TITLE_LENGTH = 160;

@Injectable()
export class AiConversationsService implements AiConversationsUseCase {
  constructor(
    @Inject(AI_CONVERSATION_REPOSITORY)
    private readonly conversations: AiConversationRepository,
    @Inject(AI_RUN_REPOSITORY)
    private readonly runs: AiRunRepository,
    @Inject(AI_RUN_MESSAGE_REPOSITORY)
    private readonly messages: AiRunMessageRepository,
  ) {}

  async list(
    userId: string,
    query: ListAiConversationsQuery = {},
  ): Promise<AiConversationView[]> {
    const rows = await this.conversations.list(userId, {
      includeArchived: query.includeArchived,
      limit: query.limit,
    });
    return rows.map((row) => this.toView(row));
  }

  async create(
    userId: string,
    command: CreateAiConversationCommand,
  ): Promise<AiConversationView> {
    const row = await this.conversations.create({
      userId,
      title: this.normalizeTitle(command.title) ?? DEFAULT_CONVERSATION_TITLE,
      providerConfigId: command.providerConfigId ?? null,
      model: command.model?.trim() || null,
    });
    return this.toView(row);
  }

  async get(userId: string, id: string): Promise<AiConversationDetail> {
    const conversation = await this.require(userId, id);
    const runs = await this.runs.listByConversation(userId, id);

    const runViews = await Promise.all(
      runs.map(async (run) => ({
        run: toAiRunStateView(run),
        messages: (await this.messages.list(userId, run.id)).map((message) =>
          toAiRunMessageView(message),
        ),
      })),
    );

    return {
      conversation: this.toView(conversation),
      runs: runViews,
      messages: runViews.flatMap((entry) => entry.messages),
    };
  }

  async update(
    userId: string,
    id: string,
    command: UpdateAiConversationCommand,
  ): Promise<AiConversationView> {
    const patch: Parameters<AiConversationRepository['update']>[2] = {};

    if (command.title !== undefined) {
      const title = this.normalizeTitle(command.title);
      if (!title) {
        throw new AiError(
          'AI_BAD_REQUEST',
          'El título de la conversación no puede estar vacío.',
        );
      }
      patch.title = title;
    }
    if (command.providerConfigId !== undefined) {
      patch.providerConfigId = command.providerConfigId;
    }
    if (command.model !== undefined) {
      patch.model = command.model?.trim() || null;
    }
    if (command.archived !== undefined) {
      patch.archivedAt = command.archived ? new Date() : null;
    }

    if (Object.keys(patch).length === 0) {
      return this.toView(await this.require(userId, id));
    }

    const row = await this.conversations.update(userId, id, patch);
    if (!row) {
      throw new AiError(
        'AI_CONVERSATION_NOT_FOUND',
        'La conversación no existe o no pertenece al usuario.',
      );
    }
    return this.toView(row);
  }

  async delete(userId: string, id: string): Promise<void> {
    const deleted = await this.conversations.delete(userId, id);
    if (!deleted) {
      throw new AiError(
        'AI_CONVERSATION_NOT_FOUND',
        'La conversación no existe o no pertenece al usuario.',
      );
    }
  }

  private async require(
    userId: string,
    id: string,
  ): Promise<AiConversationRecord> {
    const conversation = await this.conversations.get(userId, id);
    if (!conversation) {
      throw new AiError(
        'AI_CONVERSATION_NOT_FOUND',
        'La conversación no existe o no pertenece al usuario.',
      );
    }
    return conversation;
  }

  private normalizeTitle(title?: string): string | undefined {
    const value = title?.replace(/\s+/g, ' ').trim();
    if (!value) return undefined;
    return value.length > MAX_TITLE_LENGTH
      ? value.slice(0, MAX_TITLE_LENGTH).trimEnd()
      : value;
  }

  private toView(row: AiConversationRecord): AiConversationView {
    return {
      id: row.id,
      title: row.title,
      providerConfigId: row.providerConfigId,
      model: row.model,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      lastMessageAt: row.lastMessageAt?.toISOString() ?? null,
      archivedAt: row.archivedAt?.toISOString() ?? null,
    };
  }
}
