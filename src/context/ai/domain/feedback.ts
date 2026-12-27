/** Feedback del usuario sobre una respuesta del agente. */

export const AI_FEEDBACK_TYPES = ['like', 'dislike'] as const;
export type AiFeedbackType = (typeof AI_FEEDBACK_TYPES)[number];

export interface AiFeedbackRecord {
  id: string;
  userId: string;
  runId: string | null;
  messageId: string;
  type: AiFeedbackType;
  createdAt: Date;
  updatedAt: Date;
}
