import type {
  AiRunMessageRecord,
  AiRunMessageRole,
} from 'src/context/ai/domain/run';
import type { AiToolCall } from 'src/context/ai/domain/types';

export const AI_RUN_MESSAGE_REPOSITORY = Symbol('AI_RUN_MESSAGE_REPOSITORY');

export interface CreateAiRunMessageInput {
  runId: string;
  userId: string;
  sequence: number;
  role: AiRunMessageRole;
  content?: string | null;
  reasoning?: string | null;
  toolCallId?: string | null;
  toolCalls?: AiToolCall[] | null;
  name?: string | null;
}

export interface AiRunMessageRepository {
  append(input: CreateAiRunMessageInput): Promise<AiRunMessageRecord>;
  list(userId: string, runId: string): Promise<AiRunMessageRecord[]>;
  nextSequence(userId: string, runId: string): Promise<number>;
}
