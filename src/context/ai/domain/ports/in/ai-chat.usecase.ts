import type { AiChatResult } from 'src/context/ai/domain/types';

export const AI_CHAT_USECASE = Symbol('AI_CHAT_USECASE');

export interface AiChatMessageInput {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiChatInput {
  messages: AiChatMessageInput[];
  providerConfigId?: string;
  model?: string;
  maxTokens?: number;
  temperature?: number;
}

export interface AiModelsResult {
  models: string[];
  default: string;
}

export interface AiChatUseCase {
  chat(userId: string, input: AiChatInput): Promise<AiChatResult>;
  models(userId: string): Promise<AiModelsResult>;
  health(): Promise<{ status: 'ok'; timestamp: string }>;
}
