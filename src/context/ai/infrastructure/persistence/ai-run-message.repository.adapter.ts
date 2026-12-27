import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ai_run_messages } from '@prisma/client';
import { PrismaService } from 'src/prisma.service';
import type {
  AiRunMessageRecord,
  AiRunMessageRole,
} from 'src/context/ai/domain/run';
import type { AiToolCall } from 'src/context/ai/domain/types';
import type {
  AiRunMessageRepository,
  CreateAiRunMessageInput,
} from 'src/context/ai/domain/ports/out/ai-run-message.repository';

function asToolCalls(value: unknown): AiToolCall[] | null {
  if (!Array.isArray(value)) return null;
  const calls: AiToolCall[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id : '';
    const name = typeof record.name === 'string' ? record.name : '';
    if (!id || !name) continue;
    const args =
      record.arguments && typeof record.arguments === 'object'
        ? (record.arguments as Record<string, unknown>)
        : {};
    calls.push({ id, name, arguments: args });
  }
  return calls;
}

@Injectable()
export class AiRunMessageRepositoryAdapter implements AiRunMessageRepository {
  constructor(private readonly prisma: PrismaService) {}

  async append(input: CreateAiRunMessageInput): Promise<AiRunMessageRecord> {
    const row = await this.prisma.ai_run_messages.create({
      data: {
        run_id: input.runId,
        user_id: input.userId,
        sequence: input.sequence,
        role: input.role,
        content: input.content ?? null,
        reasoning: input.reasoning ?? null,
        tool_call_id: input.toolCallId ?? null,
        tool_calls:
          input.toolCalls === undefined || input.toolCalls === null
            ? undefined
            : (input.toolCalls as unknown as Prisma.InputJsonValue),
        name: input.name ?? null,
      },
    });
    return this.toDomain(row);
  }

  async list(userId: string, runId: string): Promise<AiRunMessageRecord[]> {
    const rows = await this.prisma.ai_run_messages.findMany({
      where: { run_id: runId, user_id: userId },
      orderBy: { sequence: 'asc' },
    });
    return rows.map((row) => this.toDomain(row));
  }

  async nextSequence(userId: string, runId: string): Promise<number> {
    const row = await this.prisma.ai_run_messages.findFirst({
      where: { run_id: runId, user_id: userId },
      orderBy: { sequence: 'desc' },
      select: { sequence: true },
    });
    return (row?.sequence ?? 0) + 1;
  }

  private toDomain(row: ai_run_messages): AiRunMessageRecord {
    return {
      id: row.id,
      runId: row.run_id,
      userId: row.user_id,
      sequence: row.sequence,
      role: row.role as AiRunMessageRole,
      content: row.content,
      reasoning: row.reasoning,
      toolCallId: row.tool_call_id,
      toolCalls: asToolCalls(row.tool_calls),
      name: row.name,
      createdAt: row.created_at,
    };
  }
}
