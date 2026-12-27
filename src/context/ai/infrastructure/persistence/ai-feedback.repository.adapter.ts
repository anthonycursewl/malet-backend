import { Injectable } from '@nestjs/common';
import type { ai_feedback } from '@prisma/client';
import { PrismaService } from 'src/prisma.service';
import type {
  AiFeedbackRecord,
  AiFeedbackType,
} from 'src/context/ai/domain/feedback';
import type {
  AiFeedbackRepository,
  UpsertAiFeedbackInput,
} from 'src/context/ai/domain/ports/out/ai-feedback.repository';

@Injectable()
export class AiFeedbackRepositoryAdapter implements AiFeedbackRepository {
  constructor(private readonly prisma: PrismaService) {}

  async upsert(input: UpsertAiFeedbackInput): Promise<AiFeedbackRecord> {
    const row = await this.prisma.ai_feedback.upsert({
      where: {
        user_id_message_id: {
          user_id: input.userId,
          message_id: input.messageId,
        },
      },
      create: {
        user_id: input.userId,
        run_id: input.runId,
        message_id: input.messageId,
        type: input.type,
      },
      update: {
        type: input.type,
        ...(input.runId ? { run_id: input.runId } : {}),
      },
    });
    return this.toDomain(row);
  }

  private toDomain(row: ai_feedback): AiFeedbackRecord {
    return {
      id: row.id,
      userId: row.user_id,
      runId: row.run_id,
      messageId: row.message_id,
      type: row.type as AiFeedbackType,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}
