import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ai_approvals } from '@prisma/client';
import { PrismaService } from 'src/prisma.service';
import { AiError } from 'src/context/ai/domain/errors';
import type {
  AiApprovalDecision,
  AiApprovalRecord,
  AiApprovalStatus,
} from 'src/context/ai/domain/run';
import type {
  AiApprovalRepository,
  CreateAiApprovalInput,
} from 'src/context/ai/domain/ports/out/ai-approval.repository';

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

@Injectable()
export class AiApprovalRepositoryAdapter implements AiApprovalRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateAiApprovalInput): Promise<AiApprovalRecord> {
    const row = await this.prisma.ai_approvals.create({
      data: {
        run_id: input.runId,
        user_id: input.userId,
        tool_call_id: input.toolCallId,
        tool_name: input.toolName,
        arguments: input.arguments as unknown as Prisma.InputJsonValue,
      },
    });
    return this.toDomain(row);
  }

  async get(
    userId: string,
    runId: string,
    approvalId: string,
  ): Promise<AiApprovalRecord | null> {
    const row = await this.prisma.ai_approvals.findFirst({
      where: { id: approvalId, run_id: runId, user_id: userId },
    });
    return row ? this.toDomain(row) : null;
  }

  async listByRun(userId: string, runId: string): Promise<AiApprovalRecord[]> {
    const rows = await this.prisma.ai_approvals.findMany({
      where: { run_id: runId, user_id: userId },
      orderBy: { created_at: 'asc' },
    });
    return rows.map((row) => this.toDomain(row));
  }

  async listPending(
    userId: string,
    runId: string,
  ): Promise<AiApprovalRecord[]> {
    const rows = await this.prisma.ai_approvals.findMany({
      where: { run_id: runId, user_id: userId, status: 'pending' },
      orderBy: { created_at: 'asc' },
    });
    return rows.map((row) => this.toDomain(row));
  }

  async decide(
    userId: string,
    runId: string,
    approvalId: string,
    decision: AiApprovalDecision,
    reason?: string,
  ): Promise<AiApprovalRecord> {
    const status = decision === 'approve' ? 'approved' : 'rejected';
    const now = new Date();
    const result = await this.prisma.ai_approvals.updateMany({
      where: {
        id: approvalId,
        run_id: runId,
        user_id: userId,
        status: 'pending',
      },
      data: {
        status,
        decision,
        reason: reason ?? null,
        decided_at: now,
      },
    });

    if (result.count === 0) {
      const existing = await this.get(userId, runId, approvalId);
      if (!existing) {
        throw new AiError(
          'AI_APPROVAL_NOT_FOUND',
          'La aprobación no existe o no pertenece al usuario.',
        );
      }
      throw new AiError(
        'AI_RUN_STATE',
        'La aprobación ya fue decidida o la corrida no está esperando aprobación.',
      );
    }

    const row = await this.prisma.ai_approvals.findUnique({
      where: { id: approvalId },
    });
    return this.toDomain(row as ai_approvals);
  }

  async markExecuted(
    userId: string,
    runId: string,
    approvalId: string,
    result: unknown,
    error?: string | null,
  ): Promise<AiApprovalRecord> {
    const updated = await this.prisma.ai_approvals.updateMany({
      where: { id: approvalId, run_id: runId, user_id: userId },
      data: {
        result:
          result === undefined
            ? undefined
            : (result as unknown as Prisma.InputJsonValue),
        error: error ?? null,
        executed_at: new Date(),
      },
    });

    if (updated.count === 0) {
      throw new AiError(
        'AI_APPROVAL_NOT_FOUND',
        'La aprobación no existe o no pertenece al usuario.',
      );
    }

    const row = await this.prisma.ai_approvals.findUnique({
      where: { id: approvalId },
    });
    return this.toDomain(row as ai_approvals);
  }

  private toDomain(row: ai_approvals): AiApprovalRecord {
    return {
      id: row.id,
      runId: row.run_id,
      userId: row.user_id,
      toolCallId: row.tool_call_id,
      toolName: row.tool_name,
      arguments: asObject(row.arguments),
      status: row.status as AiApprovalStatus,
      decision:
        row.decision === 'approve' || row.decision === 'reject'
          ? row.decision
          : null,
      reason: row.reason,
      result: row.result,
      error: row.error,
      createdAt: row.created_at,
      decidedAt: row.decided_at,
      executedAt: row.executed_at,
    };
  }
}
