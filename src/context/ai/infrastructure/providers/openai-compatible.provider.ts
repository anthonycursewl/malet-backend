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

function normalizeBaseUrl(value: string): string {
  return value.replace(/\/+$/, '');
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
    const data = await this.getModels();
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

  private headers(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.config.apiKey}`,
      'X-Title': 'Malet',
      ...this.config.headers,
    };
  }

  private async getModels(): Promise<any> {
    const url =
      this.config.kind === 'opencode'
        ? 'https://opencode.ai/inference/v1/models'
        : `${normalizeBaseUrl(this.config.baseUrl)}/models`;
    return requestProviderJson({
      url,
      headers: this.headers(),
      timeoutMs: this.config.timeoutMs,
    });
  }

  private async post(
    path: string,
    body: unknown,
    signal?: AbortSignal,
  ): Promise<any> {
    return requestProviderJson({
      url: `${normalizeBaseUrl(this.config.baseUrl)}${path}`,
      method: 'POST',
      body,
      headers: this.headers(),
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
