import type {
  AiMessage,
  AiModelInfo,
  AiProviderKind,
  AiProviderRuntimeConfig,
  AiProviderTestResult,
  AiToolCall,
  LlmRequest,
  LlmResponse,
} from 'src/context/ai/domain/types';
import type {
  LlmProvider,
  LlmProviderFactory,
} from 'src/context/ai/domain/ports/out/llm-provider.port';
import { requestProviderJson } from 'src/context/ai/infrastructure/providers/provider-http';
import {
  openCodeHeaders,
  providerModelsUrl,
} from 'src/context/ai/infrastructure/providers/opencode';
import { modelCapabilities } from 'src/context/ai/infrastructure/providers/model-capabilities';

function normalizeBaseUrl(value: string): string {
  return value.replace(/\/+$/, '');
}

function numberOrUndefined(value: unknown): number | undefined {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function parseCacheUsage(usage: any): {
  cachedInputTokens?: number;
  cacheCreationInputTokens?: number;
} {
  const cachedInputTokens = numberOrUndefined(usage?.cache_read_input_tokens);
  const cacheCreationInputTokens = numberOrUndefined(
    usage?.cache_creation_input_tokens,
  );
  return {
    ...(cachedInputTokens !== undefined ? { cachedInputTokens } : {}),
    ...(cacheCreationInputTokens !== undefined
      ? { cacheCreationInputTokens }
      : {}),
  };
}

function mapStopReason(
  value: string | null | undefined,
  hasToolCalls: boolean,
): LlmResponse['finishReason'] {
  if (hasToolCalls) return 'tool_calls';
  switch (value) {
    case 'max_tokens':
      return 'length';
    case 'refusal':
      return 'content_filter';
    default:
      return 'stop';
  }
}

/**
 * Adaptador nativo para la API Anthropic Messages (`/v1/messages`).
 * También sirve para gateways que exponen el formato Anthropic, como
 * OpenRouter (`https://openrouter.ai/api/v1`) y OpenCode
 * (`https://opencode.ai/inference/anthropic/v1`).
 */
export class AnthropicProvider implements LlmProvider {
  readonly kind: AiProviderKind;
  readonly format = 'anthropic' as const;

  constructor(private readonly config: AiProviderRuntimeConfig) {
    this.kind = config.kind;
  }

  async chat(request: LlmRequest): Promise<LlmResponse> {
    const cacheControl = this.cacheControl(request);
    const systemPrompt = this.systemPrompt(request.messages);
    const messages = this.toAnthropicMessages(request.messages);
    if (cacheControl) this.addHistoryBreakpoint(messages, cacheControl);

    const payload = {
      model: request.model || this.config.model,
      max_tokens: request.maxTokens ?? 4096,
      ...(systemPrompt
        ? {
            system: cacheControl
              ? [
                  {
                    type: 'text',
                    text: systemPrompt,
                    cache_control: cacheControl,
                  },
                ]
              : systemPrompt,
          }
        : {}),
      messages,
      ...(request.tools?.length
        ? {
            tools: this.toAnthropicTools(request.tools, cacheControl),
            tool_choice: { type: 'auto' },
          }
        : {}),
      ...(request.temperature !== undefined
        ? { temperature: Math.min(Math.max(request.temperature, 0), 1) }
        : {}),
    };

    const data = await this.post(
      '/messages',
      payload,
      request.signal,
      request.cache?.sessionId ?? request.cache?.key,
    );
    const blocks = Array.isArray(data?.content) ? data.content : [];
    const text = blocks
      .filter((block: any) => block?.type === 'text')
      .map((block: any) => block?.text ?? '')
      .join('');

    const toolCalls: AiToolCall[] = blocks
      .filter((block: any) => block?.type === 'tool_use')
      .map((block: any, index: number) => ({
        id: block?.id ?? `call_${index}`,
        name: block?.name ?? '',
        arguments:
          block?.input && typeof block.input === 'object' ? block.input : {},
      }))
      .filter((call: AiToolCall) => Boolean(call.name));

    const usage = data?.usage ?? {};
    const inputTokens = Number(usage.input_tokens ?? 0);
    const outputTokens = Number(usage.output_tokens ?? 0);

    return {
      text,
      toolCalls,
      finishReason: mapStopReason(data?.stop_reason, toolCalls.length > 0),
      usage: {
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
        ...parseCacheUsage(usage),
      },
      raw: data,
    };
  }

  private cacheControl(
    request: LlmRequest,
  ): { type: 'ephemeral'; ttl?: '1h' } | undefined {
    if (!request.cache?.enabled) return undefined;
    return {
      type: 'ephemeral',
      ...(request.cache.ttl === '1h' ? { ttl: '1h' as const } : {}),
    };
  }

  private toAnthropicTools(
    tools: NonNullable<LlmRequest['tools']>,
    cacheControl?: { type: 'ephemeral'; ttl?: '1h' },
  ): any[] {
    return tools.map((tool, index) => ({
      name: tool.name,
      description: tool.description,
      input_schema: tool.parameters,
      ...(cacheControl && index === tools.length - 1
        ? { cache_control: cacheControl }
        : {}),
    }));
  }

  /**
   * Marca el final del historial estable con un breakpoint. El último mensaje
   * suele ser el contexto en vivo o la pregunta nueva; cacheamos hasta el
   * penúltimo bloque para que el prefijo siga siendo reutilizable.
   */
  private addHistoryBreakpoint(
    messages: Array<{ role: 'user' | 'assistant'; content: any[] }>,
    cacheControl: { type: 'ephemeral'; ttl?: '1h' },
  ): void {
    if (messages.length < 2) return;
    const target = messages[messages.length - 2];
    const lastBlock = target.content[target.content.length - 1];
    if (lastBlock && !lastBlock.cache_control) {
      lastBlock.cache_control = cacheControl;
    }
  }

  async listModels(): Promise<AiModelInfo[]> {
    const data = await this.getModels();
    const models = Array.isArray(data?.data) ? data.data : [];
    return models
      .filter((model: any) => !model?.type || model.type === 'chat')
      .map((model: any) => ({
        id: String(model?.id ?? ''),
        name:
          model?.name || model?.display_name
            ? String(model.name ?? model.display_name)
            : undefined,
        contextWindow: numberOrUndefined(
          model?.context_length ?? model?.limit?.context,
        ),
        maxOutputTokens:
          numberOrUndefined(model?.limit?.output) ??
          numberOrUndefined(model?.top_provider?.max_completion_tokens),
        ...modelCapabilities(model),
      }))
      .filter((model: AiModelInfo) => model.id.length > 0);
  }

  async testConnection(): Promise<AiProviderTestResult> {
    try {
      const models = await this.listModels();
      return { ok: true, models };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  private systemPrompt(messages: AiMessage[]): string {
    return messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n')
      .trim();
  }

  private toAnthropicMessages(messages: AiMessage[]): any[] {
    const result: Array<{ role: 'user' | 'assistant'; content: any[] }> = [];

    for (const message of messages) {
      if (message.role === 'system') continue;

      if (message.role === 'user') {
        this.appendUserBlock(result, {
          type: 'text',
          text: message.content,
        });
        continue;
      }

      if (message.role === 'assistant') {
        const content: any[] = [];
        if (message.content) {
          content.push({ type: 'text', text: message.content });
        }
        for (const call of message.toolCalls ?? []) {
          content.push({
            type: 'tool_use',
            id: call.id,
            name: call.name,
            input: call.arguments,
          });
        }
        if (content.length > 0) {
          result.push({ role: 'assistant', content });
        }
        continue;
      }

      if (message.role === 'tool') {
        this.appendUserBlock(result, {
          type: 'tool_result',
          tool_use_id: message.toolCallId,
          content: message.content,
        });
      }
    }

    return result;
  }

  private appendUserBlock(
    messages: Array<{ role: 'user' | 'assistant'; content: any[] }>,
    block: any,
  ): void {
    const last = messages[messages.length - 1];
    if (last?.role === 'user') {
      last.content.push(block);
      return;
    }
    messages.push({ role: 'user', content: [block] });
  }

  private headers(sessionId?: string): Record<string, string> {
    return {
      'x-api-key': this.config.apiKey,
      Authorization: `Bearer ${this.config.apiKey}`,
      'anthropic-version': '2023-06-01',
      ...openCodeHeaders(this.kind, sessionId),
      ...this.config.headers,
    };
  }

  private async getModels(): Promise<any> {
    return requestProviderJson({
      url: providerModelsUrl(this.kind, this.config.baseUrl),
      headers: this.headers(),
      timeoutMs: this.config.timeoutMs,
    });
  }

  private async post(
    path: string,
    body: unknown,
    signal?: AbortSignal,
    sessionId?: string,
  ): Promise<any> {
    return requestProviderJson({
      url: `${normalizeBaseUrl(this.config.baseUrl)}${path}`,
      method: 'POST',
      body,
      headers: this.headers(sessionId),
      signal,
      timeoutMs: this.config.timeoutMs,
    });
  }
}

export class AnthropicProviderFactory implements LlmProviderFactory {
  readonly format = 'anthropic' as const;

  create(config: AiProviderRuntimeConfig): LlmProvider {
    return new AnthropicProvider(config);
  }
}
