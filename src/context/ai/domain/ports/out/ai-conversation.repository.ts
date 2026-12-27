import type { AiConversationRecord } from 'src/context/ai/domain/conversation';

export const AI_CONVERSATION_REPOSITORY = Symbol('AI_CONVERSATION_REPOSITORY');

export interface CreateAiConversationInput {
  userId: string;
  title: string;
  providerConfigId: string | null;
  model: string | null;
}

export interface UpdateAiConversationInput {
  title?: string;
  providerConfigId?: string | null;
  model?: string | null;
  lastMessageAt?: Date | null;
  archivedAt?: Date | null;
}

export interface ListAiConversationsInput {
  includeArchived?: boolean;
  limit?: number;
}

export interface AiConversationRepository {
  create(input: CreateAiConversationInput): Promise<AiConversationRecord>;
  get(userId: string, id: string): Promise<AiConversationRecord | null>;
  list(
    userId: string,
    input?: ListAiConversationsInput,
  ): Promise<AiConversationRecord[]>;
  update(
    userId: string,
    id: string,
    patch: UpdateAiConversationInput,
  ): Promise<AiConversationRecord | null>;
  delete(userId: string, id: string): Promise<boolean>;
}
