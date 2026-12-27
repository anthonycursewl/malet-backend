import { Inject, Injectable } from '@nestjs/common';
import { AiError } from 'src/context/ai/domain/errors';
import {
  AI_FEEDBACK_TYPES,
  type AiFeedbackType,
} from 'src/context/ai/domain/feedback';
import {
  AI_RUN_REPOSITORY,
  type AiRunRepository,
} from 'src/context/ai/domain/ports/out/ai-run.repository';
import {
  AI_FEEDBACK_REPOSITORY,
  type AiFeedbackRepository,
} from 'src/context/ai/domain/ports/out/ai-feedback.repository';
import type {
  AiFeedbackUseCase,
  AiFeedbackView,
  SubmitAiFeedbackCommand,
} from 'src/context/ai/domain/ports/in/ai-feedback.usecase';

const MAX_MESSAGE_ID_LENGTH = 128;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class AiFeedbackService implements AiFeedbackUseCase {
  constructor(
    @Inject(AI_FEEDBACK_REPOSITORY)
    private readonly feedback: AiFeedbackRepository,
    @Inject(AI_RUN_REPOSITORY)
    private readonly runs: AiRunRepository,
  ) {}

  async submit(
    userId: string,
    command: SubmitAiFeedbackCommand,
  ): Promise<AiFeedbackView> {
    const messageId = command.messageId?.trim();
    if (!messageId) {
      throw new AiError('AI_BAD_REQUEST', 'message_id es obligatorio.');
    }
    if (messageId.length > MAX_MESSAGE_ID_LENGTH) {
      throw new AiError(
        'AI_BAD_REQUEST',
        `message_id no puede superar ${MAX_MESSAGE_ID_LENGTH} caracteres.`,
      );
    }
    if (!AI_FEEDBACK_TYPES.includes(command.type)) {
      throw new AiError('AI_BAD_REQUEST', 'type debe ser like o dislike.');
    }

    let runId: string | null = null;
    if (command.runId) {
      if (!UUID_PATTERN.test(command.runId)) {
        throw new AiError(
          'AI_RUN_NOT_FOUND',
          'La corrida no existe o no pertenece al usuario.',
        );
      }
      const run = await this.runs.get(userId, command.runId);
      if (!run) {
        throw new AiError(
          'AI_RUN_NOT_FOUND',
          'La corrida no existe o no pertenece al usuario.',
        );
      }
      runId = run.id;
    }

    const record = await this.feedback.upsert({
      userId,
      runId,
      messageId,
      type: command.type as AiFeedbackType,
    });

    return {
      id: record.id,
      runId: record.runId,
      messageId: record.messageId,
      type: record.type,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }
}
