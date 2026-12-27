import { Inject, Injectable } from '@nestjs/common';
import { AiError } from 'src/context/ai/domain/errors';
import type { AiRunEvent } from 'src/context/ai/domain/run-events';
import {
  isTerminalRunStatus,
  type AiApprovalDecision,
  type AiRunMessageRecord,
  type AiRunRecord,
  type HarnessRunStream,
} from 'src/context/ai/domain/run';
import type { AiMessage } from 'src/context/ai/domain/types';
import {
  DEFAULT_CONVERSATION_TITLE,
  deriveConversationTitle,
  type AiConversationRecord,
} from 'src/context/ai/domain/conversation';
import { AiConfigService } from 'src/context/ai/application/ai-config.service';
import { HarnessService } from 'src/context/ai/application/harness/harness.service';
import {
  AI_RUN_REPOSITORY,
  type AiRunRepository,
} from 'src/context/ai/domain/ports/out/ai-run.repository';
import {
  AI_RUN_MESSAGE_REPOSITORY,
  type AiRunMessageRepository,
} from 'src/context/ai/domain/ports/out/ai-run-message.repository';
import {
  AI_APPROVAL_REPOSITORY,
  type AiApprovalRepository,
} from 'src/context/ai/domain/ports/out/ai-approval.repository';
import {
  AI_CONVERSATION_REPOSITORY,
  type AiConversationRepository,
} from 'src/context/ai/domain/ports/out/ai-conversation.repository';
import type {
  AiRunDetail,
  AiRunEventsResult,
  AiRunsUseCase,
  AiRunStartCommand,
} from 'src/context/ai/domain/ports/in/ai-runs.usecase';

async function drain<R>(events: AsyncGenerator<AiRunEvent, R>): Promise<R> {
  let next = await events.next();
  while (!next.done) next = await events.next();
  return next.value;
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }

    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

@Injectable()
export class AiRunsService implements AiRunsUseCase {
  constructor(
    private readonly harness: HarnessService,
    private readonly config: AiConfigService,
    @Inject(AI_RUN_REPOSITORY)
    private readonly runs: AiRunRepository,
    @Inject(AI_RUN_MESSAGE_REPOSITORY)
    private readonly messages: AiRunMessageRepository,
    @Inject(AI_APPROVAL_REPOSITORY)
    private readonly approvals: AiApprovalRepository,
    @Inject(AI_CONVERSATION_REPOSITORY)
    private readonly conversations: AiConversationRepository,
  ) {}

  async start(
    userId: string,
    command: AiRunStartCommand,
  ): Promise<HarnessRunStream> {
    const conversation = command.conversationId
      ? await this.requireConversation(userId, command.conversationId)
      : null;

    const providerConfigId =
      command.providerConfigId ?? conversation?.providerConfigId ?? undefined;
    const model = command.model ?? conversation?.model ?? undefined;

    const stream = await this.harness.start({
      userId,
      messages: this.toMessages(command),
      providerConfigId,
      conversationId: command.conversationId,
      model,
      maxTokens: command.maxTokens,
      temperature: command.temperature,
      locale: command.locale,
      signal: command.signal,
    });

    if (conversation) {
      await this.touchConversation(conversation, command, {
        providerConfigId,
        model,
      });
    }

    return stream;
  }

  async run(userId: string, command: AiRunStartCommand): Promise<AiRunDetail> {
    const stream = await this.start(userId, command);
    const result = await drain(stream.events);
    return this.get(userId, result.runId);
  }

  async get(userId: string, runId: string): Promise<AiRunDetail> {
    const run = await this.requireRun(userId, runId);
    const [messages, pending] = await Promise.all([
      this.messages.list(userId, runId),
      this.approvals.listPending(userId, runId),
    ]);

    return {
      runId: run.id,
      state: this.toRunView(run),
      messages: messages.map((message) => this.toMessageView(message)),
      pendingApprovals: pending.map((approval) => ({
        id: approval.id,
        toolCallId: approval.toolCallId,
        toolName: approval.toolName,
        arguments: approval.arguments,
        status: approval.status,
        decision: approval.decision,
        reason: approval.reason,
        createdAt: approval.createdAt.toISOString(),
        decidedAt: approval.decidedAt?.toISOString() ?? null,
        executedAt: approval.executedAt?.toISOString() ?? null,
      })),
    };
  }

  async resume(
    userId: string,
    runId: string,
    approvalId: string,
    decision: AiApprovalDecision,
    reason?: string,
    signal?: AbortSignal,
  ): Promise<HarnessRunStream> {
    const stream = await this.harness.resume({
      userId,
      runId,
      approvalId,
      decision,
      reason,
      signal,
    });

    const run = await this.runs.get(userId, runId);
    if (run?.conversationId) {
      await this.conversations.update(userId, run.conversationId, {
        lastMessageAt: new Date(),
      });
    }

    return stream;
  }

  async resumeToCompletion(
    userId: string,
    runId: string,
    approvalId: string,
    decision: AiApprovalDecision,
    reason?: string,
  ): Promise<AiRunDetail> {
    const stream = await this.resume(
      userId,
      runId,
      approvalId,
      decision,
      reason,
    );
    await drain(stream.events);
    return this.get(userId, runId);
  }

  async cancel(userId: string, runId: string): Promise<AiRunDetail> {
    await this.harness.cancel(userId, runId);
    return this.get(userId, runId);
  }

  async listEvents(userId: string, runId: string): Promise<AiRunEventsResult> {
    const run = await this.requireRun(userId, runId);
    return { status: run.status, events: run.events };
  }

  async *watchEvents(
    userId: string,
    runId: string,
    signal?: AbortSignal,
  ): AsyncGenerator<AiRunEvent> {
    let sent = 0;

    while (!signal?.aborted) {
      const run = await this.requireRun(userId, runId);

      while (sent < run.events.length) {
        yield run.events[sent++];
      }

      if (isTerminalRunStatus(run.status)) return;
      await delay(this.config.runEventPollMs, signal);
    }
  }

  private async requireConversation(
    userId: string,
    conversationId: string,
  ): Promise<AiConversationRecord> {
    const conversation = await this.conversations.get(userId, conversationId);
    if (!conversation) {
      throw new AiError(
        'AI_CONVERSATION_NOT_FOUND',
        'La conversación no existe o no pertenece al usuario.',
      );
    }
    return conversation;
  }

  private async touchConversation(
    conversation: AiConversationRecord,
    command: AiRunStartCommand,
    defaults: { providerConfigId?: string; model?: string },
  ): Promise<void> {
    const lastUser = [...command.messages]
      .reverse()
      .find((message) => message.role === 'user');

    const title =
      conversation.title === DEFAULT_CONVERSATION_TITLE && lastUser
        ? deriveConversationTitle(lastUser.content)
        : undefined;

    await this.conversations.update(conversation.userId, conversation.id, {
      lastMessageAt: new Date(),
      ...(title ? { title } : {}),
      ...(!conversation.providerConfigId && defaults.providerConfigId
        ? { providerConfigId: defaults.providerConfigId }
        : {}),
      ...(!conversation.model && defaults.model
        ? { model: defaults.model }
        : {}),
    });
  }

  private async requireRun(
    userId: string,
    runId: string,
  ): Promise<AiRunRecord> {
    const run = await this.runs.get(userId, runId);
    if (!run) {
      throw new AiError('AI_RUN_NOT_FOUND', 'La corrida de IA no existe.');
    }
    return run;
  }

  private toMessages(command: AiRunStartCommand): AiMessage[] {
    const history = command.messages.slice(-this.config.maxHistoryMessages);
    if (!history.some((message) => message.role === 'user')) {
      throw new AiError(
        'AI_BAD_REQUEST',
        'La conversación necesita al menos un mensaje del usuario.',
      );
    }

    return history.map((message) =>
      message.role === 'assistant'
        ? { role: 'assistant', content: message.content }
        : { role: message.role, content: message.content },
    );
  }

  private toRunView(run: AiRunRecord) {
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

  private toMessageView(message: AiRunMessageRecord) {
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
}
