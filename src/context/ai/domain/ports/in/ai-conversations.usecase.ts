import type {
  AiRunMessageView,
  AiRunStateView,
} from 'src/context/ai/domain/ports/in/ai-runs.usecase';

export const AI_CONVERSATIONS_USECASE = Symbol('AI_CONVERSATIONS_USECASE');

export interface AiConversationView {
  id: string;
  title: string;
  providerConfigId: string | null;
  model: string | null;
  createdAt: string;
  updatedAt: string;
  lastMessageAt: string | null;
  archivedAt: string | null;
}

export interface CreateAiConversationCommand {
  title?: string;
  providerConfigId?: string;
  model?: string;
}

export interface UpdateAiConversationCommand {
  title?: string;
  archived?: boolean;
  providerConfigId?: string | null;
  model?: string | null;
}

export interface ListAiConversationsQuery {
  includeArchived?: boolean;
  limit?: number;
}

export interface AiConversationRunView {
  run: AiRunStateView;
  messages: AiRunMessageView[];
}

export interface AiConversationDetail {
  conversation: AiConversationView;
  /** Corridas ordenadas de más antigua a más reciente, con su transcrito. */
  runs: AiConversationRunView[];
  /** Todos los mensajes aplanados y ordenados para restaurar el chat. */
  messages: AiRunMessageView[];
}

export interface AiConversationsUseCase {
  list(
    userId: string,
    query?: ListAiConversationsQuery,
  ): Promise<AiConversationView[]>;
  create(
    userId: string,
    command: CreateAiConversationCommand,
  ): Promise<AiConversationView>;
  get(userId: string, id: string): Promise<AiConversationDetail>;
  update(
    userId: string,
    id: string,
    command: UpdateAiConversationCommand,
  ): Promise<AiConversationView>;
  delete(userId: string, id: string): Promise<void>;
}
