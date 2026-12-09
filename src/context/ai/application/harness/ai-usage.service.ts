import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AiProviderKind, AiUsage } from 'src/context/ai/domain/types';
import {
  AI_USAGE_REPOSITORY,
  type AiUsageRepository,
} from 'src/context/ai/domain/ports/out/ai-usage.repository';

@Injectable()
export class AiUsageService {
  private readonly logger = new Logger(AiUsageService.name);

  constructor(
    @Inject(AI_USAGE_REPOSITORY)
    private readonly usage: AiUsageRepository,
  ) {}

  async record(input: {
    userId: string;
    runId: string;
    provider: AiProviderKind;
    model: string;
    usage: AiUsage;
    toolCalls: number;
    latencyMs: number;
  }): Promise<void> {
    try {
      await this.usage.record({
        userId: input.userId,
        runId: input.runId,
        provider: input.provider,
        model: input.model,
        inputTokens: input.usage.inputTokens,
        outputTokens: input.usage.outputTokens,
        totalTokens: input.usage.totalTokens,
        cachedInputTokens: input.usage.cachedInputTokens,
        cacheCreationInputTokens: input.usage.cacheCreationInputTokens,
        toolCalls: input.toolCalls,
        latencyMs: input.latencyMs,
      });
    } catch (error) {
      this.logger.warn(
        `Could not record AI usage for run ${input.runId}: ${
          (error as Error)?.message ?? 'unknown error'
        }`,
      );
    }
  }
}
