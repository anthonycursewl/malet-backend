import type { AiRunEvent } from 'src/context/ai/domain/run-events';
import type {
  AiApiFormat,
  AiProviderKind,
  AiToolCall,
  AiUsage,
  HarnessRunResult,
  HarnessToolStep,
} from 'src/context/ai/domain/types';

export const AI_RUN_STATUSES = [
  'running',
  'awaiting_approval',
  'completed',
  'failed',
  'cancelled',
] as const;

export type AiRunStatus = (typeof AI_RUN_STATUSES)[number];

export const AI_APPROVAL_STATUSES = [
  'pending',
  'approved',
  'rejected',
] as const;

export type AiApprovalStatus = (typeof AI_APPROVAL_STATUSES)[number];

export type AiApprovalDecision = 'approve' | 'reject';

export interface AiRunRecord {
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
  usage: AiUsage;
  toolCalls: number;
  finishReason: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  steps: HarnessToolStep[];
  events: AiRunEvent[];
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
}

export type AiRunMessageRole = 'system' | 'user' | 'assistant' | 'tool';

export interface AiRunMessageRecord {
  id: string;
  runId: string;
  userId: string;
  sequence: number;
  role: AiRunMessageRole;
  content: string | null;
  reasoning: string | null;
  toolCallId: string | null;
  toolCalls: AiToolCall[] | null;
  name: string | null;
  createdAt: Date;
}

export interface AiApprovalRecord {
  id: string;
  runId: string;
  userId: string;
  toolCallId: string;
  toolName: string;
  arguments: Record<string, unknown>;
  status: AiApprovalStatus;
  decision: AiApprovalDecision | null;
  reason: string | null;
  result: unknown;
  error: string | null;
  createdAt: Date;
  decidedAt: Date | null;
  executedAt: Date | null;
}

/** Stream de una corrida recién creada o reanudada. */
export interface HarnessRunStream {
  runId: string;
  events: AsyncGenerator<AiRunEvent, HarnessRunResult>;
}

export interface HarnessResumeInput {
  userId: string;
  runId: string;
  approvalId: string;
  decision: AiApprovalDecision;
  reason?: string;
  signal?: AbortSignal;
}

export function isTerminalRunStatus(status: AiRunStatus): boolean {
  return (
    status === 'completed' || status === 'failed' || status === 'cancelled'
  );
}
