import type { AiProviderKind } from 'src/context/ai/domain/types';

export const AI_USAGE_REPOSITORY = Symbol('AI_USAGE_REPOSITORY');

export interface AiUsageEventInput {
  userId: string;
  runId: string;
  provider: AiProviderKind;
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  cachedInputTokens?: number;
  cacheCreationInputTokens?: number;
  toolCalls: number;
  latencyMs: number;
}

export interface AiUsageRepository {
  record(event: AiUsageEventInput): Promise<void>;
}
