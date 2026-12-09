import { AiError } from 'src/context/ai/domain/errors';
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

const DEFAULT_TIMEOUT_MS = 60_000;

function normalizeBaseUrl(value: string): string {
  return value.replace(/\/+$/, '');
}

function parseJsonObject(value: unknown): Record<string, unknown> {
  if (!value) return {};
  if (typeof value === 'object') return value as Record<string, unknown>;
  if (typeof value !== 'string') return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function parseRetryAfter(value: string | null): number {
  if (!value) return 60;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 60;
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
 * Cubre OpenAI, Gemini (endpoint compatible), Anthropic (compatibilidad),
 * OpenRouter, Groq, Ollama y gateways propios.
 */
export class OpenAiCompatibleProvider implements LlmProvider {
  constructor(
    readonly kind: AiProviderKind,
    private readonly config: AiProviderRuntimeConfig,
  ) {}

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
    };

    const data = await this.post('/chat/completions', payload, request.signal);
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
      },
      raw: data,
    };
  }

  async listModels(): Promise<AiModelInfo[]> {
    const data = await this.get('/models');
    const models = Array.isArray(data?.data) ? data.data : [];
    return models
      .map((model: any) => ({
        id: String(model?.id ?? ''),
        name: model?.name ? String(model.name) : undefined,
        contextWindow: model?.context_length
          ? Number(model.context_length)
          : undefined,
        supportsTools: true,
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

  private async get(path: string): Promise<any> {
    return this.request(path, { method: 'GET' });
  }

  private async post(
    path: string,
    body: unknown,
    signal?: AbortSignal,
  ): Promise<any> {
    return this.request(path, {
      method: 'POST',
      body: JSON.stringify(body),
      signal,
    });
  }

  private async request(
    path: string,
    init: RequestInit & { signal?: AbortSignal },
  ): Promise<any> {
    const url = `${normalizeBaseUrl(this.config.baseUrl)}${path}`;
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this.config.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    );
    const onAbort = () => controller.abort();

    if (init.signal) {
      if (init.signal.aborted) controller.abort();
      else init.signal.addEventListener('abort', onAbort, { once: true });
    }

    try {
      const response = await fetch(url, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${this.config.apiKey}`,
          'X-Title': 'Malet',
          ...this.config.headers,
          ...(init.headers ?? {}),
        },
        signal: controller.signal,
      });

      const data = await this.parseBody(response);

      if (!response.ok) {
        throw this.toAiError(
          response.status,
          data,
          response.headers.get('retry-after'),
        );
      }

      return data;
    } catch (error) {
      if (error instanceof AiError) throw error;
      if ((error as Error)?.name === 'AbortError') {
        throw new AiError(
          'AI_UNAVAILABLE',
          'La solicitud al proveedor de IA tardó demasiado.',
        );
      }
      throw new AiError(
        'AI_UNAVAILABLE',
        `No se pudo conectar con el proveedor de IA: ${
          (error as Error)?.message ?? 'error desconocido'
        }`,
      );
    } finally {
      clearTimeout(timeout);
      init.signal?.removeEventListener('abort', onAbort);
    }
  }

  private async parseBody(response: Response): Promise<any> {
    const text = await response.text();
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch {
      return { raw: text };
    }
  }

  private toAiError(
    status: number,
    data: any,
    retryAfter: string | null = null,
  ): AiError {
    const message =
      data?.error?.message ??
      data?.message ??
      data?.raw ??
      `Proveedor de IA respondió ${status}`;

    if (status === 401 || status === 403) {
      return new AiError(
        'AI_AUTH_FAILED',
        'La API key del proveedor no es válida o no tiene permisos.',
      );
    }
    if (status === 429) {
      return new AiError(
        'AI_RATE_LIMIT',
        'El proveedor de IA limitó las solicitudes. Espera un momento.',
        parseRetryAfter(retryAfter),
      );
    }
    if (status === 400 || status === 422) {
      return new AiError('AI_BAD_REQUEST', String(message));
    }
    return new AiError('AI_UNAVAILABLE', String(message));
  }
}

export class OpenAiCompatibleProviderFactory implements LlmProviderFactory {
  constructor(readonly kind: AiProviderKind) {}

  create(config: AiProviderRuntimeConfig): LlmProvider {
    return new OpenAiCompatibleProvider(this.kind, {
      ...config,
      kind: this.kind,
    });
  }
}
