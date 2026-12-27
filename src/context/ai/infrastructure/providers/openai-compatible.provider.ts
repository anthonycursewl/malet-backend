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
import {
  parseJsonObject,
  requestProviderJson,
} from 'src/context/ai/infrastructure/providers/provider-http';
import {
  openCodeHeaders,
  providerModelsUrl,
} from 'src/context/ai/infrastructure/providers/opencode';
import { modelCapabilities } from 'src/context/ai/infrastructure/providers/model-capabilities';

function normalizeBaseUrl(value: string): string {
  return value.replace(/\/+$/, '');
}

/** Proveedores que aceptan `prompt_cache_key` sin romper su contrato. */
const PROMPT_CACHE_KEY_KINDS: ReadonlySet<AiProviderKind> = new Set([
  'openai',
  'openai-compatible',
  'openrouter',
  'custom',
]);

function numberOrUndefined(value: unknown): number | undefined {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

/**
 * Extrae contadores de caché de los distintos dialectos compatibles con
 * OpenAI (OpenAI, OpenRouter, DeepSeek, gateways propios).
 */
function parseCacheUsage(usage: any): {
  cachedInputTokens?: number;
  cacheCreationInputTokens?: number;
} {
  const details = usage?.prompt_tokens_details ?? {};
  const cachedInputTokens =
    numberOrUndefined(details.cached_tokens) ??
    numberOrUndefined(usage?.cache_read_input_tokens) ??
    numberOrUndefined(usage?.prompt_cache_hit_tokens);
  const cacheCreationInputTokens =
    numberOrUndefined(details.cache_write_tokens) ??
    numberOrUndefined(usage?.cache_creation_input_tokens);

  return {
    ...(cachedInputTokens !== undefined ? { cachedInputTokens } : {}),
    ...(cacheCreationInputTokens !== undefined
      ? { cacheCreationInputTokens }
      : {}),
  };
}

function mapFinishReason(
  value: string | null | undefined,
  hasToolCalls: boolean,
): LlmResponse['finishReason'] {
  if (hasToolCalls) return 'tool_calls';
  switch (value) {
    case 'stop':
      return 'stop';
    case 'length':
      return 'length';
    case 'content_filter':
      return 'content_filter';
    default:
      return 'stop';
  }
}

/**
 * Adaptador para cualquier API compatible con OpenAI Chat Completions.
 * Cubre OpenAI, Gemini (endpoint compatible), OpenRouter, OpenCode,
 * Groq, Ollama y gateways propios.
 */
export class OpenAiCompatibleProvider implements LlmProvider {
  readonly kind: AiProviderKind;
  readonly format = 'openai' as const;

  constructor(private readonly config: AiProviderRuntimeConfig) {
    this.kind = config.kind;
  }

  async chat(request: LlmRequest): Promise<LlmResponse> {
    const payload = {
      model: request.model || this.config.model,
      messages: this.toOpenAiMessages(request.messages),
      ...(request.tools?.length
        ? {
            tools: request.tools.map((tool) => ({
              type: 'function',
              function: {
                name: tool.name,
                description: tool.description,
                parameters: tool.parameters,
              },
            })),
            tool_choice: 'auto',
          }
        : {}),
      ...(request.temperature !== undefined
        ? { temperature: request.temperature }
        : {}),
      ...(request.maxTokens !== undefined
        ? { max_tokens: request.maxTokens }
        : {}),
      ...this.cachePayload(request),
    };

    const data = await this.post(
      '/chat/completions',
      payload,
      request.signal,
      request.cache?.sessionId ?? request.cache?.key,
    );
    const choice = data?.choices?.[0];
    const message = choice?.message ?? {};
    const toolCalls: AiToolCall[] = (message.tool_calls ?? [])
      .map((call: any, index: number) => ({
        id: call?.id ?? `call_${index}`,
        name: call?.function?.name ?? '',
        arguments: parseJsonObject(call?.function?.arguments),
      }))
      .filter((call: AiToolCall) => Boolean(call.name));

    const usage = data?.usage ?? {};
    const inputTokens = Number(usage.prompt_tokens ?? 0);
    const outputTokens = Number(usage.completion_tokens ?? 0);

    return {
      text: typeof message.content === 'string' ? message.content : '',
      toolCalls,
      finishReason: mapFinishReason(
        choice?.finish_reason,
        toolCalls.length > 0,
      ),
      usage: {
        inputTokens,
        outputTokens,
        totalTokens: Number(usage.total_tokens ?? inputTokens + outputTokens),
        ...parseCacheUsage(usage),
      },
      raw: data,
    };
  }

  /**
   * OpenAI y la mayoría de gateways cachean prefijos automáticamente. Solo
   * enviamos la clave estable donde el contrato la acepta; Gemini/OpenCode,
   * Groq y Ollama usan caché implícita y podrían rechazar campos extra.
   */
  private cachePayload(request: LlmRequest): Record<string, unknown> {
    if (!request.cache?.enabled) return {};
    const payload: Record<string, unknown> = {};
    if (PROMPT_CACHE_KEY_KINDS.has(this.kind)) {
      payload.prompt_cache_key = request.cache.key;
    }
    if (this.kind === 'openrouter') {
      payload.session_id = request.cache.sessionId ?? request.cache.key;
    }
    return payload;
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
        contextWindow:
          numberOrUndefined(model?.context_length) ??
          numberOrUndefined(model?.limit?.context),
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

  private toOpenAiMessages(messages: AiMessage[]): any[] {
    return messages.map((message) => {
      if (message.role === 'tool') {
        return {
          role: 'tool',
          tool_call_id: message.toolCallId,
          content: message.content,
        };
      }

      if (message.role === 'assistant') {
        return {
          role: 'assistant',
          content: message.content || null,
          ...(message.toolCalls?.length
            ? {
                tool_calls: message.toolCalls.map((call) => ({
                  id: call.id,
                  type: 'function',
                  function: {
                    name: call.name,
                    arguments: JSON.stringify(call.arguments),
                  },
                })),
              }
            : {}),
        };
      }

      return { role: message.role, content: message.content };
    });
  }

  private headers(sessionId?: string): Record<string, string> {
    return {
      Authorization: `Bearer ${this.config.apiKey}`,
      'X-Title': 'Malet',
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

export class OpenAiCompatibleProviderFactory implements LlmProviderFactory {
  readonly format = 'openai' as const;

  create(config: AiProviderRuntimeConfig): LlmProvider {
    return new OpenAiCompatibleProvider(config);
  }
}
