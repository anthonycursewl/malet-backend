import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ai_runs } from '@prisma/client';
import { PrismaService } from 'src/prisma.service';
import { AiError } from 'src/context/ai/domain/errors';
import type { AiRunEvent } from 'src/context/ai/domain/run-events';
import type { AiRunRecord, AiRunStatus } from 'src/context/ai/domain/run';
import type {
  AiApiFormat,
  AiFinishReason,
  AiProviderKind,
  HarnessToolStep,
} from 'src/context/ai/domain/types';
import type {
  AiRunRepository,
  CreateAiRunInput,
  UpdateAiRunInput,
} from 'src/context/ai/domain/ports/out/ai-run.repository';

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

@Injectable()
export class AiRunRepositoryAdapter implements AiRunRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateAiRunInput): Promise<AiRunRecord> {
    const row = await this.prisma.ai_runs.create({
      data: {
        id: input.id,
        user_id: input.userId,
        status: input.status,
        provider: input.provider,
        api_format: input.format,
        model: input.model,
        provider_config_id: input.providerConfigId,
        conversation_id: input.conversationId,
        locale: input.locale,
        temperature: input.temperature,
        max_tokens: input.maxTokens,
      },
    });
    return this.toDomain(row);
  }

  async get(userId: string, runId: string): Promise<AiRunRecord | null> {
    const row = await this.prisma.ai_runs.findFirst({
      where: { id: runId, user_id: userId },
    });
    return row ? this.toDomain(row) : null;
  }

  async listByConversation(
    userId: string,
    conversationId: string,
  ): Promise<AiRunRecord[]> {
    const rows = await this.prisma.ai_runs.findMany({
      where: { user_id: userId, conversation_id: conversationId },
      orderBy: { created_at: 'asc' },
    });
    return rows.map((row) => this.toDomain(row));
  }

  async update(
    userId: string,
    runId: string,
    patch: UpdateAiRunInput,
  ): Promise<AiRunRecord> {
    const data: Prisma.ai_runsUpdateManyMutationInput = {};

    if (patch.status !== undefined) data.status = patch.status;
    if (patch.usage) {
      data.input_tokens = patch.usage.inputTokens;
      data.output_tokens = patch.usage.outputTokens;
      data.total_tokens = patch.usage.totalTokens;
      data.cached_input_tokens = patch.usage.cachedInputTokens ?? 0;
      data.cache_creation_input_tokens =
        patch.usage.cacheCreationInputTokens ?? 0;
    }
    if (patch.toolCalls !== undefined) data.tool_calls = patch.toolCalls;
    if (patch.finishReason !== undefined) {
      data.finish_reason = patch.finishReason;
    }
    if (patch.errorCode !== undefined) data.error_code = patch.errorCode;
    if (patch.errorMessage !== undefined) {
      data.error_message = patch.errorMessage;
    }
    if (patch.steps !== undefined) {
      data.steps = patch.steps as unknown as Prisma.InputJsonValue;
    }
    if (patch.completedAt !== undefined) {
      data.completed_at = patch.completedAt;
    }

    const result = await this.prisma.ai_runs.updateMany({
      where: { id: runId, user_id: userId },
      data,
    });
    if (result.count === 0) {
      throw new AiError('AI_RUN_NOT_FOUND', 'La corrida de IA no existe.');
    }

    const row = await this.prisma.ai_runs.findUnique({ where: { id: runId } });
    return this.toDomain(row as ai_runs);
  }

  async appendEvents(
    userId: string,
    runId: string,
    events: AiRunEvent[],
  ): Promise<void> {
    const row = await this.prisma.ai_runs.findFirst({
      where: { id: runId, user_id: userId },
      select: { events: true },
    });
    if (!row) {
      throw new AiError('AI_RUN_NOT_FOUND', 'La corrida de IA no existe.');
    }

    const next = [...asArray<AiRunEvent>(row.events), ...events];
    await this.prisma.ai_runs.update({
      where: { id: runId },
      data: { events: next as unknown as Prisma.InputJsonValue },
    });
  }

  async getEvents(userId: string, runId: string): Promise<AiRunEvent[]> {
    const row = await this.prisma.ai_runs.findFirst({
      where: { id: runId, user_id: userId },
      select: { events: true },
    });
    if (!row) {
      throw new AiError('AI_RUN_NOT_FOUND', 'La corrida de IA no existe.');
    }
    return asArray<AiRunEvent>(row.events);
  }

  private toDomain(row: ai_runs): AiRunRecord {
    return {
      id: row.id,
      userId: row.user_id,
      status: row.status as AiRunStatus,
      provider: row.provider as AiProviderKind,
      format: row.api_format as AiApiFormat,
      model: row.model,
      providerConfigId: row.provider_config_id,
      conversationId: row.conversation_id,
      locale: row.locale === 'es' || row.locale === 'en' ? row.locale : null,
      temperature: row.temperature,
      maxTokens: row.max_tokens,
      usage: {
        inputTokens: row.input_tokens,
        outputTokens: row.output_tokens,
        totalTokens: row.total_tokens,
        cachedInputTokens: row.cached_input_tokens,
        cacheCreationInputTokens: row.cache_creation_input_tokens,
      },
      toolCalls: row.tool_calls,
      finishReason: row.finish_reason as AiFinishReason | null,
      errorCode: row.error_code,
      errorMessage: row.error_message,
      steps: asArray<HarnessToolStep>(row.steps),
      events: asArray<AiRunEvent>(row.events),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      completedAt: row.completed_at,
    };
  }
}
