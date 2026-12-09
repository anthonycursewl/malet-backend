import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AiError } from 'src/context/ai/domain/errors';
import type {
  AiFinishReason,
  AiToolCall,
  AiUsage,
  HarnessRunInput,
  HarnessRunResult,
  HarnessToolStep,
} from 'src/context/ai/domain/types';
import type { ResolvedProvider } from 'src/context/ai/application/harness/provider-registry.service';
import { AiConfigService } from 'src/context/ai/application/ai-config.service';
import { ProviderRegistryService } from 'src/context/ai/application/harness/provider-registry.service';
import { PromptBuilderService } from 'src/context/ai/application/harness/prompt-builder.service';
import { ToolRegistryService } from 'src/context/ai/application/harness/tool-registry.service';
import { AiUsageService } from 'src/context/ai/application/harness/ai-usage.service';

function emptyUsage(): AiUsage {
  return { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
}

function addUsage(total: AiUsage, next: AiUsage): AiUsage {
  return {
    inputTokens: total.inputTokens + (next.inputTokens ?? 0),
    outputTokens: total.outputTokens + (next.outputTokens ?? 0),
    totalTokens: total.totalTokens + (next.totalTokens ?? 0),
  };
}

@Injectable()
export class HarnessService {
  private readonly logger = new Logger(HarnessService.name);

  constructor(
    private readonly providers: ProviderRegistryService,
    private readonly promptBuilder: PromptBuilderService,
    private readonly tools: ToolRegistryService,
    private readonly usage: AiUsageService,
    private readonly config: AiConfigService,
  ) {}

  async run(input: HarnessRunInput): Promise<HarnessRunResult> {
    const startedAt = Date.now();
    const runId = randomUUID();
    const resolved = await this.providers.resolve(
      input.userId,
      input.providerConfigId,
    );
    const model = input.model || resolved.model;
    const messages = await this.promptBuilder.build(input);
    const steps: HarnessToolStep[] = [];
    let usage = emptyUsage();

    for (let iteration = 0; iteration < this.config.maxToolSteps; iteration++) {
      const response = await resolved.provider.chat({
        model,
        messages,
        tools: this.tools.schemas(),
        temperature: input.temperature,
        maxTokens: input.maxTokens,
        signal: input.signal,
      });

      usage = addUsage(usage, response.usage);
      messages.push({
        role: 'assistant',
        content: response.text,
        toolCalls: response.toolCalls,
      });

      if (response.toolCalls.length === 0) {
        return this.finish({
          input,
          runId,
          resolved,
          model,
          usage,
          steps,
          startedAt,
          finishReason: response.finishReason,
          content: response.text,
        });
      }

      const pendingApprovals: AiToolCall[] = [];
      for (const call of response.toolCalls) {
        const outcome = await this.runToolCall(
          input,
          runId,
          call,
          steps,
          messages,
        );
        if (outcome === 'pending') pendingApprovals.push(call);
      }

      if (pendingApprovals.length > 0) {
        return this.finish({
          input,
          runId,
          resolved,
          model,
          usage,
          steps,
          startedAt,
          finishReason: 'approval_required',
          content: response.text,
          pendingApprovals,
        });
      }
    }

    return this.finish({
      input,
      runId,
      resolved,
      model,
      usage,
      steps,
      startedAt,
      finishReason: 'length',
      content:
        'No pude completar la tarea dentro del límite de pasos. Intenta dividirla en una solicitud más pequeña.',
    });
  }

  private async runToolCall(
    input: HarnessRunInput,
    runId: string,
    call: AiToolCall,
    steps: HarnessToolStep[],
    messages: HarnessRunInput['messages'],
  ): Promise<'ok' | 'pending'> {
    const tool = this.tools.get(call.name);
    if (!tool) {
      const error = `Herramienta no encontrada: ${call.name}`;
      steps.push({
        type: 'tool',
        name: call.name,
        status: 'error',
        durationMs: 0,
        input: call.arguments,
        error,
      });
      messages.push({
        role: 'tool',
        toolCallId: call.id,
        content: JSON.stringify({ error }),
      });
      return 'ok';
    }

    if (tool.scope === 'write') {
      const approved = input.approveTool
        ? await input.approveTool(call)
        : false;
      if (!approved) return 'pending';
    }

    const startedAt = Date.now();
    try {
      const parsed = this.tools.parseInput(tool, call.arguments);
      const output = await tool.execute(
        {
          userId: input.userId,
          runId,
          locale: input.locale,
          signal: input.signal,
        },
        parsed,
      );
      steps.push({
        type: 'tool',
        name: tool.name,
        status: 'ok',
        durationMs: Date.now() - startedAt,
        input: parsed,
        output,
      });
      messages.push({
        role: 'tool',
        toolCallId: call.id,
        content: JSON.stringify(output ?? null),
      });
      return 'ok';
    } catch (error) {
      const message =
        error instanceof AiError
          ? error.message
          : ((error as Error)?.message ?? 'La herramienta falló');
      this.logger.warn(`Tool ${tool.name} failed: ${message}`);
      steps.push({
        type: 'tool',
        name: tool.name,
        status: 'error',
        durationMs: Date.now() - startedAt,
        input: call.arguments,
        error: message,
      });
      messages.push({
        role: 'tool',
        toolCallId: call.id,
        content: JSON.stringify({ error: message }),
      });
      return 'ok';
    }
  }

  private async finish(params: {
    input: HarnessRunInput;
    runId: string;
    resolved: ResolvedProvider;
    model: string;
    usage: AiUsage;
    steps: HarnessToolStep[];
    startedAt: number;
    finishReason: AiFinishReason;
    content: string;
    pendingApprovals?: AiToolCall[];
  }): Promise<HarnessRunResult> {
    await this.usage.record({
      userId: params.input.userId,
      runId: params.runId,
      provider: params.resolved.kind,
      model: params.model,
      usage: params.usage,
      toolCalls: params.steps.length,
      latencyMs: Date.now() - params.startedAt,
    });

    return {
      runId: params.runId,
      content: params.content,
      provider: params.resolved.kind,
      model: params.model,
      usage: params.usage,
      finishReason: params.finishReason,
      steps: params.steps,
      pendingApprovals: params.pendingApprovals,
    };
  }
}
