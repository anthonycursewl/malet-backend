import type { AiFeedbackType } from 'src/context/ai/domain/feedback';

export const AI_FEEDBACK_USECASE = Symbol('AI_FEEDBACK_USECASE');

export interface SubmitAiFeedbackCommand {
  messageId: string;
  type: AiFeedbackType;
  runId?: string;
}

export interface AiFeedbackView {
  id: string;
  runId: string | null;
  messageId: string;
  type: AiFeedbackType;
  createdAt: string;
  updatedAt: string;
}

export interface AiFeedbackUseCase {
  submit(
    userId: string,
    command: SubmitAiFeedbackCommand,
  ): Promise<AiFeedbackView>;
}
