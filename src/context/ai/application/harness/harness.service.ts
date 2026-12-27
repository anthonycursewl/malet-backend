import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AiError } from 'src/context/ai/domain/errors';
import type {
  AiRunEvent,
  AiRunEventPayload,
} from 'src/context/ai/domain/run-events';
import {
  isTerminalRunStatus,
  type AiRunRecord,
  type HarnessResumeInput,
  type HarnessRunStream,
} from 'src/context/ai/domain/run';
import type {
  AiApiFormat,
  AiCacheDirective,
  AiFinishReason,
  AiMessage,
  AiToolCall,
  AiUsage,
  HarnessRunInput,
  HarnessRunResult,
  HarnessToolStep,
  LlmResponse,
} from 'src/context/ai/domain/types';
import type { ResolvedProvider } from 'src/context/ai/application/harness/provider-registry.service';
import { AiConfigService } from 'src/context/ai/application/ai-config.service';
import { aiCacheDirective } from 'src/context/ai/application/harness/ai-cache';
import { ProviderRegistryService } from 'src/context/ai/application/harness/provider-registry.service';
import { PromptBuilderService } from 'src/context/ai/application/harness/prompt-builder.service';
import { ToolRegistryService } from 'src/context/ai/application/harness/tool-registry.service';
import { AiUsageService } from 'src/context/ai/application/harness/ai-usage.service';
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
import type { AiApprovalRecord } from 'src/context/ai/domain/run';
import type { AiTool } from 'src/context/ai/domain/ports/out/ai-tool.port';

interface RunContext {
  runId: string;
  userId: string;
  provider: ResolvedProvider;
  format: AiApiFormat;
  model: string;
  conversationId: string | null;
  cache: AiCacheDirective;
  locale?: 'es' | 'en';
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  messages: AiMessage[];
  steps: HarnessToolStep[];
  usage: AiUsage;
  segmentUsage: AiUsage;
  segmentToolCalls: number;
  segmentStartedAt: number;
  segmentRecorded: boolean;
  nextSequence: number;
}

interface LoopOptions {
  approveTool?: (call: AiToolCall) => Promise<boolean>;
}

type ToolOutcome =
  | {
      status: 'ok';
      durationMs: number;
      output: unknown;
    }
  | {
      status: 'error';
      durationMs: number;
      error: string;
    };

function emptyUsage(): AiUsage {
  return { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
}

function addUsage(total: AiUsage, next: AiUsage): AiUsage {
  const cachedInputTokens =
    (total.cachedInputTokens ?? 0) + (next.cachedInputTokens ?? 0);
  const cacheCreationInputTokens =
    (total.cacheCreationInputTokens ?? 0) +
    (next.cacheCreationInputTokens ?? 0);

  return {
    inputTokens: total.inputTokens + (next.inputTokens ?? 0),
    outputTokens: total.outputTokens + (next.outputTokens ?? 0),
    totalTokens: total.totalTokens + (next.totalTokens ?? 0),
    ...(cachedInputTokens > 0 ? { cachedInputTokens } : {}),
    ...(cacheCreationInputTokens > 0 ? { cacheCreationInputTokens } : {}),
  };
}

async function drainRun<R>(events: AsyncGenerator<AiRunEvent, R>): Promise<R> {
  let next = await events.next();
  while (!next.done) next = await events.next();
  return next.value;
}

@Injectable()
export class HarnessService {
  private readonly logger = new Logger(HarnessService.name);
  private readonly activeRuns = new Map<string, AbortController>();

  constructor(
    private readonly providers: ProviderRegistryService,
    private readonly promptBuilder: PromptBuilderService,
    private readonly tools: ToolRegistryService,
    private readonly usage: AiUsageService,
    private readonly config: AiConfigService,
    @Inject(AI_RUN_REPOSITORY)
    private readonly runs: AiRunRepository,
    @Inject(AI_RUN_MESSAGE_REPOSITORY)
    private readonly messages: AiRunMessageRepository,
    @Inject(AI_APPROVAL_REPOSITORY)
    private readonly approvals: AiApprovalRepository,
  ) {}

  /** Mode síncrono heredado: consume el stream internamente. */
  async run(input: HarnessRunInput): Promise<HarnessRunResult> {
    const stream = await this.start(input);
    return drainRun(stream.events);
  }

  /** Crea y persiste una corrida, devolviendo los eventos normalizados. */
  async start(input: HarnessRunInput): Promise<HarnessRunStream> {
    const context = await this.createRun(input);
    return {
      runId: context.runId,
      events: this.execute(context, input),
    };
  }

  /** Reanuda una corrida pausada tras aprobar o rechazar una tool. */
  async resume(input: HarnessResumeInput): Promise<HarnessRunStream> {
    const run = await this.runs.get(input.userId, input.runId);
    if (!run) {
      throw new AiError('AI_RUN_NOT_FOUND', 'La corrida de IA no existe.');
    }
    if (isTerminalRunStatus(run.status)) {
      throw new AiError(
        'AI_RUN_STATE',
        'La corrida ya terminó y no se puede reanudar.',
      );
    }

    const approval = await this.approvals.get(
      input.userId,
      input.runId,
      input.approvalId,
    );
    if (!approval) {
      throw new AiError(
        'AI_APPROVAL_NOT_FOUND',
        'La aprobación no existe o no pertenece al usuario.',
      );
    }
    if (approval.status !== 'pending') {
      throw new AiError('AI_RUN_STATE', 'La aprobación ya fue decidida.');
    }

    const context = await this.loadContext(run);
    return {
      runId: run.id,
      events: this.resumeExecution(context, input, approval),
    };
  }

  /** Cancela una corrida activa o en espera de aprobación. */
  async cancel(userId: string, runId: string): Promise<AiRunRecord> {
    const run = await this.runs.get(userId, runId);
    if (!run) {
      throw new AiError('AI_RUN_NOT_FOUND', 'La corrida de IA no existe.');
    }
    if (isTerminalRunStatus(run.status)) return run;

    const updated = await this.runs.update(userId, runId, {
      status: 'cancelled',
      finishReason: 'cancelled',
      completedAt: new Date(),
    });

    const controller = this.activeRuns.get(runId);
    if (controller) {
      // El generador activo detecta el abort y emite `run.cancelled`.
      controller.abort();
      return updated;
    }

    await this.runs.appendEvents(userId, runId, [
      this.buildEvent(runId, {
        type: 'run.cancelled',
        reason: 'La corrida fue cancelada por el usuario.',
      }),
    ]);
    return updated;
  }

  private cacheFor(
    resolved: ResolvedProvider,
    model: string,
    userId: string,
    conversationId?: string,
  ): AiCacheDirective {
    return aiCacheDirective({
      enabled: this.config.cacheEnabled,
      ttl: this.config.cacheTtl,
      identity: {
        userId,
        provider: resolved.kind,
        format: resolved.format,
        providerConfigId: resolved.configId,
        model,
        conversationId,
      },
    });
  }

  private async createRun(input: HarnessRunInput): Promise<RunContext> {
    const resolved = await this.providers.resolve(
      input.userId,
      input.providerConfigId,
    );
    const model = input.model || resolved.model;
    const messages = await this.promptBuilder.build(input);
    const runId = randomUUID();

    const context: RunContext = {
      runId,
      userId: input.userId,
      provider: resolved,
      format: resolved.format,
      model,
      conversationId: input.conversationId ?? null,
      cache: this.cacheFor(resolved, model, input.userId, input.conversationId),
      locale: input.locale,
      temperature: input.temperature,
      maxTokens: input.maxTokens,
      messages: [],
      steps: [],
      usage: emptyUsage(),
      segmentUsage: emptyUsage(),
      segmentToolCalls: 0,
      segmentStartedAt: Date.now(),
      segmentRecorded: false,
      nextSequence: 1,
    };

    await this.runs.create({
      id: runId,
      userId: input.userId,
      status: 'running',
      provider: resolved.kind,
      format: resolved.format,
      model,
      providerConfigId: resolved.configId,
      conversationId: input.conversationId ?? null,
      locale: input.locale ?? null,
      temperature: input.temperature ?? null,
      maxTokens: input.maxTokens ?? null,
    });

    for (const message of messages) {
      context.messages.push(message);
      await this.persistMessage(context, message);
    }

    return context;
  }

  private async loadContext(run: AiRunRecord): Promise<RunContext> {
    const resolved = await this.providers.resolve(
      run.userId,
      run.providerConfigId ?? undefined,
    );
    const rows = await this.messages.list(run.userId, run.id);
    const messages = rows.map((row) => this.toAiMessage(row));
    const lastSequence = rows.reduce(
      (max, row) => Math.max(max, row.sequence),
      0,
    );

    return {
      runId: run.id,
      userId: run.userId,
      provider: resolved,
      format: resolved.format,
      model: run.model,
      conversationId: run.conversationId,
      cache: this.cacheFor(
        resolved,
        run.model,
        run.userId,
        run.conversationId ?? undefined,
      ),
      locale: run.locale ?? undefined,
      temperature: run.temperature ?? undefined,
      maxTokens: run.maxTokens ?? undefined,
      messages,
      steps: run.steps,
      usage: run.usage,
      segmentUsage: emptyUsage(),
      segmentToolCalls: 0,
      segmentStartedAt: Date.now(),
      segmentRecorded: false,
      nextSequence: lastSequence + 1,
    };
  }

  private async *execute(
    context: RunContext,
    input: HarnessRunInput,
  ): AsyncGenerator<AiRunEvent, HarnessRunResult> {
    const { controller, dispose } = this.linkAbort(input.signal);
    context.signal = controller.signal;
    this.activeRuns.set(context.runId, controller);

    try {
      const current = await this.runs.get(context.userId, context.runId);
      if (current?.status === 'cancelled') {
        return this.result(context, 'La corrida fue cancelada.', 'cancelled');
      }

      yield await this.emit(context, {
        type: 'run.started',
        status: 'running',
        provider: context.provider.kind,
        format: context.format,
        model: context.model,
      });

      return yield* this.loop(context, { approveTool: input.approveTool });
    } catch (error) {
      return yield* this.failRun(context, error);
    } finally {
      this.activeRuns.delete(context.runId);
      dispose();
    }
  }

  private async *resumeExecution(
    context: RunContext,
    input: HarnessResumeInput,
    approval: AiApprovalRecord,
  ): AsyncGenerator<AiRunEvent, HarnessRunResult> {
    const { controller, dispose } = this.linkAbort(input.signal);
    context.signal = controller.signal;
    this.activeRuns.set(context.runId, controller);

    try {
      await this.runs.update(context.userId, context.runId, {
        status: 'running',
      });

      const call: AiToolCall = {
        id: approval.toolCallId,
        name: approval.toolName,
        arguments: approval.arguments,
      };

      if (input.decision === 'approve') {
        await this.approvals.decide(
          context.userId,
          context.runId,
          approval.id,
          'approve',
          input.reason,
        );

        yield await this.emit(context, {
          type: 'tool.started',
          toolCallId: call.id,
          name: call.name,
          input: call.arguments,
        });

        const outcome = await this.executeToolNow(
          context,
          this.tools.get(call.name),
          call,
        );
        await this.approvals.markExecuted(
          context.userId,
          context.runId,
          approval.id,
          outcome.status === 'ok' ? outcome.output : null,
          outcome.status === 'error' ? outcome.error : null,
        );

        yield await this.emit(context, {
          type: 'tool.completed',
          toolCallId: call.id,
          name: call.name,
          status: outcome.status,
          durationMs: outcome.durationMs,
          ...(outcome.status === 'ok'
            ? { output: outcome.output }
            : { error: outcome.error }),
        });
      } else {
        await this.approvals.decide(
          context.userId,
          context.runId,
          approval.id,
          'reject',
          input.reason,
        );
        await this.appendRejectedTool(context, call);
        yield await this.emit(context, {
          type: 'tool.completed',
          toolCallId: call.id,
          name: call.name,
          status: 'error',
          durationMs: 0,
          error: 'El usuario rechazó la ejecución de la herramienta.',
        });
      }

      const remaining = await this.approvals.listPending(
        context.userId,
        context.runId,
      );
      if (remaining.length > 0) {
        await this.persistRun(context, {
          status: 'awaiting_approval',
          finishReason: 'approval_required',
        });
        await this.recordSegment(context);
        for (const pending of remaining) {
          yield await this.emit(context, {
            type: 'tool.approval_required',
            approvalId: pending.id,
            toolCallId: pending.toolCallId,
            name: pending.toolName,
            arguments: pending.arguments,
          });
        }
        return this.result(
          context,
          '',
          'approval_required',
          remaining.map((pending) => ({
            id: pending.toolCallId,
            name: pending.toolName,
            arguments: pending.arguments,
          })),
        );
      }

      return yield* this.loop(context, {});
    } catch (error) {
      return yield* this.failRun(context, error);
    } finally {
      this.activeRuns.delete(context.runId);
      dispose();
    }
  }

  private async *loop(
    context: RunContext,
    options: LoopOptions,
  ): AsyncGenerator<AiRunEvent, HarnessRunResult> {
    for (let iteration = 0; iteration < this.config.maxToolSteps; iteration++) {
      if (context.signal?.aborted) {
        return yield* this.finishCancelled(context);
      }

      let response: LlmResponse;
      try {
        response = await context.provider.provider.chat({
          model: context.model,
          messages: context.messages,
          tools: this.tools.schemas(),
          temperature: context.temperature,
          maxTokens: context.maxTokens,
          signal: context.signal,
          cache: context.cache,
        });
      } catch (error) {
        if (context.signal?.aborted) {
          return yield* this.finishCancelled(context);
        }
        throw error;
      }

      context.usage = addUsage(context.usage, response.usage);
      context.segmentUsage = addUsage(context.segmentUsage, response.usage);

      if (context.signal?.aborted) {
        return yield* this.finishCancelled(context);
      }

      if (response.reasoning) {
        yield await this.emit(context, {
          type: 'reasoning.delta',
          delta: response.reasoning,
        });
      }
      if (response.text) {
        yield await this.emit(context, {
          type: 'text.delta',
          delta: response.text,
        });
      }

      const assistant: AiMessage = {
        role: 'assistant',
        content: response.text,
        toolCalls: response.toolCalls,
      };
      context.messages.push(assistant);
      await this.persistMessage(context, assistant, response.reasoning);

      if (response.toolCalls.length === 0) {
        return yield* this.finishCompleted(
          context,
          response.finishReason,
          response.text,
        );
      }

      const pending: AiToolCall[] = [];
      for (const call of response.toolCalls) {
        if (context.signal?.aborted) {
          return yield* this.finishCancelled(context);
        }
        const outcome = yield* this.executeTool(context, call, options);
        if (outcome === 'pending') pending.push(call);
      }

      if (pending.length > 0) {
        return yield* this.finishPaused(context, response.text, pending);
      }
    }

    return yield* this.finishCompleted(
      context,
      'length',
      'No pude completar la tarea dentro del límite de pasos. Intenta dividirla en una solicitud más pequeña.',
    );
  }

  private async *executeTool(
    context: RunContext,
    call: AiToolCall,
    options: LoopOptions,
  ): AsyncGenerator<AiRunEvent, 'ok' | 'pending'> {
    const tool = this.tools.get(call.name);
    if (!tool) {
      yield await this.emit(context, {
        type: 'tool.started',
        toolCallId: call.id,
        name: call.name,
        input: call.arguments,
      });

      const error = `Herramienta no encontrada: ${call.name}`;
      this.pushStep(context, {
        type: 'tool',
        name: call.name,
        status: 'error',
        durationMs: 0,
        input: call.arguments,
        error,
      });
      await this.appendToolMessage(context, call.id, { error });

      yield await this.emit(context, {
        type: 'tool.completed',
        toolCallId: call.id,
        name: call.name,
        status: 'error',
        durationMs: 0,
        error,
      });
      return 'ok';
    }

    if (tool.scope === 'write') {
      const approved = options.approveTool
        ? await options.approveTool(call)
        : false;
      if (!approved) {
        const approval = await this.approvals.create({
          runId: context.runId,
          userId: context.userId,
          toolCallId: call.id,
          toolName: tool.name,
          arguments: call.arguments,
        });
        yield await this.emit(context, {
          type: 'tool.approval_required',
          approvalId: approval.id,
          toolCallId: call.id,
          name: tool.name,
          arguments: call.arguments,
        });
        return 'pending';
      }
    }

    yield await this.emit(context, {
      type: 'tool.started',
      toolCallId: call.id,
      name: tool.name,
      input: call.arguments,
    });

    const outcome = await this.executeToolNow(context, tool, call);
    yield await this.emit(context, {
      type: 'tool.completed',
      toolCallId: call.id,
      name: tool.name,
      status: outcome.status,
      durationMs: outcome.durationMs,
      ...(outcome.status === 'ok'
        ? { output: outcome.output }
        : { error: outcome.error }),
    });
    return 'ok';
  }

  private async executeToolNow(
    context: RunContext,
    tool: AiTool | null,
    call: AiToolCall,
  ): Promise<ToolOutcome> {
    const startedAt = Date.now();

    if (!tool) {
      const error = `Herramienta no encontrada: ${call.name}`;
      this.pushStep(context, {
        type: 'tool',
        name: call.name,
        status: 'error',
        durationMs: 0,
        input: call.arguments,
        error,
      });
      await this.appendToolMessage(context, call.id, { error });
      return { status: 'error', durationMs: 0, error };
    }

    try {
      const parsed = this.tools.parseInput(tool, call.arguments);
      const output = await tool.execute(
        {
          userId: context.userId,
          runId: context.runId,
          locale: context.locale,
          signal: context.signal,
        },
        parsed,
      );
      const durationMs = Date.now() - startedAt;
      this.pushStep(context, {
        type: 'tool',
        name: tool.name,
        status: 'ok',
        durationMs,
        input: parsed,
        output,
      });
      await this.appendToolMessage(context, call.id, output ?? null);
      return { status: 'ok', durationMs, output };
    } catch (error) {
      const message =
        error instanceof AiError
          ? error.message
          : ((error as Error)?.message ?? 'La herramienta falló');
      this.logger.warn(`Tool ${tool.name} failed: ${message}`);
      const durationMs = Date.now() - startedAt;
      this.pushStep(context, {
        type: 'tool',
        name: tool.name,
        status: 'error',
        durationMs,
        input: call.arguments,
        error: message,
      });
      await this.appendToolMessage(context, call.id, { error: message });
      return { status: 'error', durationMs, error: message };
    }
  }

  private async appendRejectedTool(
    context: RunContext,
    call: AiToolCall,
  ): Promise<void> {
    const error = 'El usuario rechazó la ejecución de la herramienta.';
    this.pushStep(context, {
      type: 'tool',
      name: call.name,
      status: 'error',
      durationMs: 0,
      input: call.arguments,
      error,
    });
    await this.appendToolMessage(context, call.id, {
      rejected: true,
      error,
    });
  }

  private async *finishCompleted(
    context: RunContext,
    finishReason: AiFinishReason,
    content: string,
  ): AsyncGenerator<AiRunEvent, HarnessRunResult> {
    await this.persistRun(context, {
      status: 'completed',
      finishReason,
      completedAt: new Date(),
    });
    await this.recordSegment(context);

    yield await this.emit(context, {
      type: 'run.completed',
      status: 'completed',
      finishReason,
      content,
      usage: context.usage,
      steps: context.steps,
    });

    return this.result(context, content, finishReason);
  }

  private async *finishPaused(
    context: RunContext,
    content: string,
    pending: AiToolCall[],
  ): AsyncGenerator<AiRunEvent, HarnessRunResult> {
    await this.persistRun(context, {
      status: 'awaiting_approval',
      finishReason: 'approval_required',
    });
    await this.recordSegment(context);

    return this.result(context, content, 'approval_required', pending);
  }

  private async *finishCancelled(
    context: RunContext,
  ): AsyncGenerator<AiRunEvent, HarnessRunResult> {
    const reason = 'La corrida fue cancelada por el usuario.';
    await this.persistRun(context, {
      status: 'cancelled',
      finishReason: 'cancelled',
      completedAt: new Date(),
    });
    await this.recordSegment(context);
    yield await this.emit(context, { type: 'run.cancelled', reason });
    return this.result(context, reason, 'cancelled');
  }

  private async *failRun(
    context: RunContext,
    error: unknown,
  ): AsyncGenerator<AiRunEvent, never> {
    const failure =
      error instanceof AiError
        ? error
        : new AiError(
            'AI_UNAVAILABLE',
            (error as Error)?.message ??
              'El servicio de IA no está disponible.',
          );

    await this.persistRun(context, {
      status: 'failed',
      finishReason: 'error',
      errorCode: failure.code,
      errorMessage: failure.message,
      completedAt: new Date(),
    });
    await this.recordSegment(context);
    yield await this.emit(context, {
      type: 'run.error',
      code: failure.code,
      message: failure.message,
    });
    throw failure;
  }

  private async persistRun(
    context: RunContext,
    patch: {
      status: AiRunRecord['status'];
      finishReason?: AiFinishReason;
      errorCode?: string;
      errorMessage?: string;
      completedAt?: Date;
    },
  ): Promise<void> {
    await this.runs.update(context.userId, context.runId, {
      status: patch.status,
      usage: context.usage,
      toolCalls: context.steps.length,
      finishReason: patch.finishReason ?? null,
      errorCode: patch.errorCode ?? null,
      errorMessage: patch.errorMessage ?? null,
      steps: context.steps,
      ...(patch.completedAt ? { completedAt: patch.completedAt } : {}),
    });
  }

  private async recordSegment(context: RunContext): Promise<void> {
    if (context.segmentRecorded) return;
    context.segmentRecorded = true;

    await this.usage.record({
      userId: context.userId,
      runId: context.runId,
      provider: context.provider.kind,
      model: context.model,
      usage: context.segmentUsage,
      toolCalls: context.segmentToolCalls,
      latencyMs: Date.now() - context.segmentStartedAt,
    });
  }

  private async persistMessage(
    context: RunContext,
    message: AiMessage,
    reasoning?: string,
  ): Promise<void> {
    if (message.role === 'tool') {
      await this.messages.append({
        runId: context.runId,
        userId: context.userId,
        sequence: context.nextSequence++,
        role: 'tool',
        content: message.content,
        toolCallId: message.toolCallId,
      });
      return;
    }

    if (message.role === 'assistant') {
      await this.messages.append({
        runId: context.runId,
        userId: context.userId,
        sequence: context.nextSequence++,
        role: 'assistant',
        content: message.content,
        reasoning: reasoning ?? null,
        toolCalls: message.toolCalls?.length ? message.toolCalls : null,
      });
      return;
    }

    await this.messages.append({
      runId: context.runId,
      userId: context.userId,
      sequence: context.nextSequence++,
      role: message.role,
      content: message.content,
      name: message.name ?? null,
    });
  }

  private async appendToolMessage(
    context: RunContext,
    toolCallId: string,
    output: unknown,
  ): Promise<void> {
    const message: AiMessage = {
      role: 'tool',
      toolCallId,
      content: JSON.stringify(output ?? null),
    };
    context.messages.push(message);
    await this.persistMessage(context, message);
  }

  private toAiMessage(row: {
    role: string;
    content: string | null;
    toolCallId: string | null;
    toolCalls: AiToolCall[] | null;
    name?: string | null;
  }): AiMessage {
    if (row.role === 'assistant') {
      return {
        role: 'assistant',
        content: row.content ?? '',
        ...(row.toolCalls?.length ? { toolCalls: row.toolCalls } : {}),
      };
    }
    if (row.role === 'tool') {
      return {
        role: 'tool',
        toolCallId: row.toolCallId ?? '',
        content: row.content ?? '',
      };
    }
    return {
      role: row.role === 'user' ? 'user' : 'system',
      content: row.content ?? '',
      ...(row.name ? { name: row.name } : {}),
    };
  }

  private pushStep(context: RunContext, step: HarnessToolStep): void {
    context.steps.push(step);
    context.segmentToolCalls += 1;
  }

  private result(
    context: RunContext,
    content: string,
    finishReason: AiFinishReason,
    pendingApprovals?: AiToolCall[],
  ): HarnessRunResult {
    return {
      runId: context.runId,
      content,
      provider: context.provider.kind,
      model: context.model,
      usage: context.usage,
      finishReason,
      steps: context.steps,
      pendingApprovals,
    };
  }

  private async emit(
    context: RunContext,
    payload: AiRunEventPayload,
  ): Promise<AiRunEvent> {
    const event = this.buildEvent(context.runId, payload);
    await this.runs.appendEvents(context.userId, context.runId, [event]);
    return event;
  }

  private buildEvent(runId: string, payload: AiRunEventPayload): AiRunEvent {
    return {
      ...payload,
      runId,
      createdAt: new Date().toISOString(),
    } as AiRunEvent;
  }

  private linkAbort(signal?: AbortSignal): {
    controller: AbortController;
    dispose: () => void;
  } {
    const controller = new AbortController();
    if (!signal) return { controller, dispose: () => undefined };

    const onAbort = () => controller.abort();
    if (signal.aborted) {
      controller.abort();
      return { controller, dispose: () => undefined };
    }

    signal.addEventListener('abort', onAbort, { once: true });
    return {
      controller,
      dispose: () => signal.removeEventListener('abort', onAbort),
    };
  }
}
