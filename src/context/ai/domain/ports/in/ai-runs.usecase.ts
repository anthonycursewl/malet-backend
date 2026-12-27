import type { AiRunEvent } from 'src/context/ai/domain/run-events';
import type {
  AiApprovalDecision,
  AiApprovalRecord,
  AiApprovalStatus,
  AiRunMessageRecord,
  AiRunRecord,
  AiRunStatus,
  HarnessRunStream,
} from 'src/context/ai/domain/run';
import type {
  AiApiFormat,
  AiProviderKind,
  AiToolCall,
  AiUsage,
  HarnessToolStep,
} from 'src/context/ai/domain/types';
import type { AiChatMessageInput } from 'src/context/ai/domain/ports/in/ai-chat.usecase';

export const AI_RUNS_USECASE = Symbol('AI_RUNS_USECASE');

export interface AiRunStartCommand {
  messages: AiChatMessageInput[];
  providerConfigId?: string;
  conversationId?: string;
  model?: string;
  maxTokens?: number;
  temperature?: number;
  locale?: 'es' | 'en';
  signal?: AbortSignal;
}

export interface AiRunStateView {
  id: string;
  status: AiRunStatus;
  provider: AiProviderKind;
  format: AiApiFormat;
  model: string;
  providerConfigId: string | null;
  conversationId: string | null;
  locale: 'es' | 'en' | null;
  usage: AiUsage;
  toolCalls: number;
  finishReason: string | null;
  error: { code: string; message: string } | null;
  steps: HarnessToolStep[];
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface AiRunMessageView {
  id: string;
  sequence: number;
  role: AiRunMessageRecord['role'];
  content: string | null;
  reasoning: string | null;
  toolCallId: string | null;
  toolCalls: AiToolCall[] | null;
  name: string | null;
  createdAt: string;
}

export interface AiApprovalView {
  id: string;
  toolCallId: string;
  toolName: string;
  arguments: Record<string, unknown>;
  status: AiApprovalStatus;
  decision: AiApprovalDecision | null;
  reason: string | null;
  createdAt: string;
  decidedAt: string | null;
  executedAt: string | null;
}

export interface AiRunDetail {
  runId: string;
  state: AiRunStateView;
  messages: AiRunMessageView[];
  pendingApprovals: AiApprovalView[];
}

export interface AiRunEventsResult {
  status: AiRunStatus;
  events: AiRunEvent[];
}

export interface AiRunsUseCase {
  start(userId: string, command: AiRunStartCommand): Promise<HarnessRunStream>;
  run(userId: string, command: AiRunStartCommand): Promise<AiRunDetail>;
  get(userId: string, runId: string): Promise<AiRunDetail>;
  resume(
    userId: string,
    runId: string,
    approvalId: string,
    decision: AiApprovalDecision,
    reason?: string,
    signal?: AbortSignal,
  ): Promise<HarnessRunStream>;
  resumeToCompletion(
    userId: string,
    runId: string,
    approvalId: string,
    decision: AiApprovalDecision,
    reason?: string,
  ): Promise<AiRunDetail>;
  cancel(userId: string, runId: string): Promise<AiRunDetail>;
  listEvents(userId: string, runId: string): Promise<AiRunEventsResult>;
  watchEvents(
    userId: string,
    runId: string,
    signal?: AbortSignal,
  ): AsyncGenerator<AiRunEvent>;
}

export type { AiRunRecord, AiApprovalRecord };
