import type {
  AiApiFormat,
  AiFinishReason,
  AiProviderKind,
  AiUsage,
  HarnessToolStep,
} from 'src/context/ai/domain/types';

/**
 * Eventos normalizados que produce el harness. Son independientes del
 * proveedor y del transporte: el mismo stream alimenta SSE, la persistencia y
 * el modo síncrono de `/ai/chat`.
 */
export type AiRunEventPayload =
  | {
      type: 'run.started';
      status: 'running';
      provider: AiProviderKind;
      format: AiApiFormat;
      model: string;
    }
  | { type: 'text.delta'; delta: string }
  | { type: 'reasoning.delta'; delta: string }
  | {
      type: 'tool.started';
      toolCallId: string;
      name: string;
      input: Record<string, unknown>;
    }
  | {
      type: 'tool.completed';
      toolCallId: string;
      name: string;
      status: 'ok' | 'error';
      durationMs: number;
      output?: unknown;
      error?: string;
    }
  | {
      type: 'tool.approval_required';
      approvalId: string;
      toolCallId: string;
      name: string;
      arguments: Record<string, unknown>;
    }
  | {
      type: 'run.completed';
      status: 'completed';
      finishReason: AiFinishReason;
      content: string;
      usage: AiUsage;
      steps: HarnessToolStep[];
    }
  | { type: 'run.error'; code: string; message: string }
  | { type: 'run.cancelled'; reason?: string };

export type AiRunEventType = AiRunEventPayload['type'];

export type AiRunEvent = AiRunEventPayload & {
  runId: string;
  createdAt: string;
};
