import type {
  AiApprovalDecision,
  AiApprovalRecord,
} from 'src/context/ai/domain/run';

export const AI_APPROVAL_REPOSITORY = Symbol('AI_APPROVAL_REPOSITORY');

export interface CreateAiApprovalInput {
  runId: string;
  userId: string;
  toolCallId: string;
  toolName: string;
  arguments: Record<string, unknown>;
}

export interface AiApprovalRepository {
  create(input: CreateAiApprovalInput): Promise<AiApprovalRecord>;
  get(
    userId: string,
    runId: string,
    approvalId: string,
  ): Promise<AiApprovalRecord | null>;
  listByRun(userId: string, runId: string): Promise<AiApprovalRecord[]>;
  listPending(userId: string, runId: string): Promise<AiApprovalRecord[]>;
  decide(
    userId: string,
    runId: string,
    approvalId: string,
    decision: AiApprovalDecision,
    reason?: string,
  ): Promise<AiApprovalRecord>;
  markExecuted(
    userId: string,
    runId: string,
    approvalId: string,
    result: unknown,
    error?: string | null,
  ): Promise<AiApprovalRecord>;
}
