import type {
  AiFeedbackRecord,
  AiFeedbackType,
} from 'src/context/ai/domain/feedback';

export const AI_FEEDBACK_REPOSITORY = Symbol('AI_FEEDBACK_REPOSITORY');

export interface UpsertAiFeedbackInput {
  userId: string;
  runId: string | null;
  messageId: string;
  type: AiFeedbackType;
}

export interface AiFeedbackRepository {
  upsert(input: UpsertAiFeedbackInput): Promise<AiFeedbackRecord>;
}
