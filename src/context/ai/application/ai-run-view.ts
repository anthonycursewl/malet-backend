import type {
  AiRunMessageRecord,
  AiRunRecord,
} from 'src/context/ai/domain/run';
import type {
  AiRunMessageView,
  AiRunStateView,
} from 'src/context/ai/domain/ports/in/ai-runs.usecase';

/** Vista estable de una corrida, compartida por runs y conversaciones. */
export function toAiRunStateView(run: AiRunRecord): AiRunStateView {
  return {
    id: run.id,
    status: run.status,
    provider: run.provider,
    format: run.format,
    model: run.model,
    providerConfigId: run.providerConfigId,
    conversationId: run.conversationId,
    locale: run.locale,
    usage: run.usage,
    toolCalls: run.toolCalls,
    finishReason: run.finishReason,
    error:
      run.errorCode || run.errorMessage
        ? {
            code: run.errorCode ?? 'AI_UNAVAILABLE',
            message: run.errorMessage ?? 'La corrida falló.',
          }
        : null,
    steps: run.steps,
    createdAt: run.createdAt.toISOString(),
    updatedAt: run.updatedAt.toISOString(),
    completedAt: run.completedAt?.toISOString() ?? null,
  };
}

export function toAiRunMessageView(
  message: AiRunMessageRecord,
): AiRunMessageView {
  return {
    id: message.id,
    sequence: message.sequence,
    role: message.role,
    content: message.content,
    reasoning: message.reasoning,
    toolCallId: message.toolCallId,
    toolCalls: message.toolCalls,
    name: message.name,
    createdAt: message.createdAt.toISOString(),
  };
}
