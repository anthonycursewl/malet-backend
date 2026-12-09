import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma.service';
import type {
  AiUsageEventInput,
  AiUsageRepository,
} from 'src/context/ai/domain/ports/out/ai-usage.repository';

@Injectable()
export class AiUsageRepositoryAdapter implements AiUsageRepository {
  constructor(private readonly prisma: PrismaService) {}

  async record(event: AiUsageEventInput): Promise<void> {
    await this.prisma.ai_usage_events.create({
      data: {
        user_id: event.userId,
        run_id: event.runId,
        provider: event.provider,
        model: event.model,
        input_tokens: event.inputTokens,
        output_tokens: event.outputTokens,
        total_tokens: event.totalTokens,
        cached_input_tokens: event.cachedInputTokens ?? 0,
        cache_creation_input_tokens: event.cacheCreationInputTokens ?? 0,
        tool_calls: event.toolCalls,
        latency_ms: event.latencyMs,
      },
    });
  }
}
