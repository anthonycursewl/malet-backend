import { Injectable, Logger } from '@nestjs/common';
import type {
  AiChatInput,
  AiChatUseCase,
  AiModelsResult,
} from 'src/context/ai/domain/ports/in/ai-chat.usecase';
import type { AiChatResult, AiMessage } from 'src/context/ai/domain/types';
import { AiError } from 'src/context/ai/domain/errors';
import { AiConfigService } from 'src/context/ai/application/ai-config.service';
import { HarnessService } from 'src/context/ai/application/harness/harness.service';
import { ProviderRegistryService } from 'src/context/ai/application/harness/provider-registry.service';

@Injectable()
export class AiChatService implements AiChatUseCase {
  private readonly logger = new Logger(AiChatService.name);

  constructor(
    private readonly harness: HarnessService,
    private readonly providers: ProviderRegistryService,
    private readonly config: AiConfigService,
  ) {}

  async chat(userId: string, input: AiChatInput): Promise<AiChatResult> {
    const history = input.messages.slice(-this.config.maxHistoryMessages);
    if (!history.some((message) => message.role === 'user')) {
      throw new AiError(
        'AI_BAD_REQUEST',
        'La conversación necesita al menos un mensaje del usuario.',
      );
    }

    const messages: AiMessage[] = history.map((message) =>
      message.role === 'assistant'
        ? { role: 'assistant', content: message.content }
        : { role: message.role, content: message.content },
    );

    const result = await this.harness.run({
      userId,
      messages,
      providerConfigId: input.providerConfigId,
      model: input.model,
      maxTokens: input.maxTokens,
      temperature: input.temperature,
    });

    return { ...result, createdAt: new Date() };
  }

  async models(userId: string): Promise<AiModelsResult> {
    const fallback = this.config.defaultModel;

    try {
      const models = await this.providers.modelsForUser(userId);
      const ids = models
        .map((model) => model.id)
        .filter((id): id is string => Boolean(id));
      return {
        models: ids.length > 0 ? ids : [fallback],
        default: ids[0] ?? fallback,
      };
    } catch (error) {
      if (error instanceof AiError) {
        this.logger.warn(`Could not list AI models: ${error.message}`);
        return { models: [fallback], default: fallback };
      }
      throw error;
    }
  }

  async health(): Promise<{ status: 'ok'; timestamp: string }> {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }
}
