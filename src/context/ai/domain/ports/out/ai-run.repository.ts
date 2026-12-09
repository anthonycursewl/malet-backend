import type { AiRunEvent } from 'src/context/ai/domain/run-events';
import type { AiRunRecord, AiRunStatus } from 'src/context/ai/domain/run';
import type {
  AiApiFormat,
  AiFinishReason,
  AiProviderKind,
  AiUsage,
  HarnessToolStep,
} from 'src/context/ai/domain/types';

export const AI_RUN_REPOSITORY = Symbol('AI_RUN_REPOSITORY');

export interface CreateAiRunInput {
  id: string;
  userId: string;
  status: AiRunStatus;
  provider: AiProviderKind;
  format: AiApiFormat;
  model: string;
  providerConfigId: string | null;
  conversationId: string | null;
  locale: 'es' | 'en' | null;
  temperature: number | null;
  maxTokens: number | null;
}

export interface UpdateAiRunInput {
  status?: AiRunStatus;
  usage?: AiUsage;
  toolCalls?: number;
  finishReason?: AiFinishReason | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  steps?: HarnessToolStep[];
  completedAt?: Date | null;
}

export interface AiRunRepository {
  create(input: CreateAiRunInput): Promise<AiRunRecord>;
  get(userId: string, runId: string): Promise<AiRunRecord | null>;
  listByConversation(
    userId: string,
    conversationId: string,
  ): Promise<AiRunRecord[]>;
  update(
    userId: string,
    runId: string,
    patch: UpdateAiRunInput,
  ): Promise<AiRunRecord>;
  appendEvents(
    userId: string,
    runId: string,
    events: AiRunEvent[],
  ): Promise<void>;
  getEvents(userId: string, runId: string): Promise<AiRunEvent[]>;
}
