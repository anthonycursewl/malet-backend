import { AnthropicProvider } from 'src/context/ai/infrastructure/providers/anthropic.provider';

function response(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (key: string) => headers[key] ?? null },
    text: async () => JSON.stringify(body),
  } as any;
}

function provider() {
  return new AnthropicProvider({
    kind: 'anthropic',
    format: 'anthropic',
    apiKey: 'sk-ant-test',
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-sonnet-4-5',
  });
}

describe('AnthropicProvider', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('maps messages, tools and tool results to the Anthropic format', async () => {
    global.fetch = jest.fn().mockResolvedValue(
      response({
        content: [
          { type: 'text', text: 'Hola' },
          {
            type: 'tool_use',
            id: 'tool-1',
            name: 'get_accounts',
            input: { take: 5 },
          },
        ],
        stop_reason: 'tool_use',
        usage: { input_tokens: 10, output_tokens: 4 },
      }),
    );

    const result = await provider().chat({
      model: 'claude-sonnet-4-5',
      maxTokens: 100,
      temperature: 1.5,
      tools: [
        {
          name: 'get_accounts',
          description: 'List accounts',
          parameters: { type: 'object', properties: {} },
        },
      ],
      messages: [
        { role: 'system', content: 'Sistema' },
        { role: 'user', content: 'Hola' },
        {
          role: 'assistant',
          content: '',
          toolCalls: [
            { id: 'tool-1', name: 'get_accounts', arguments: { take: 5 } },
          ],
        },
        { role: 'tool', toolCallId: 'tool-1', content: '{"ok":true}' },
      ],
    });

    expect(result.text).toBe('Hola');
    expect(result.toolCalls).toEqual([
      { id: 'tool-1', name: 'get_accounts', arguments: { take: 5 } },
    ]);
    expect(result.finishReason).toBe('tool_calls');
    expect(result.usage).toEqual({
      inputTokens: 10,
      outputTokens: 4,
      totalTokens: 14,
    });

    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    const body = JSON.parse(init.body);
    expect(body.system).toBe('Sistema');
    expect(body.max_tokens).toBe(100);
    expect(body.temperature).toBe(1);
    expect(body.tools).toEqual([
      {
        name: 'get_accounts',
        description: 'List accounts',
        input_schema: { type: 'object', properties: {} },
      },
    ]);
    expect(body.messages).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'Hola' }] },
      {
        role: 'assistant',
        content: [
          {
            type: 'tool_use',
            id: 'tool-1',
            name: 'get_accounts',
            input: { take: 5 },
          },
        ],
      },
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 'tool-1',
            content: '{"ok":true}',
          },
        ],
      },
    ]);
    expect(init.headers['x-api-key']).toBe('sk-ant-test');
    expect(init.headers['anthropic-version']).toBe('2023-06-01');
  });

  it('maps rate limits to AI_RATE_LIMIT with retry seconds', async () => {
    global.fetch = jest.fn().mockResolvedValue(
      response({ error: { message: 'Rate limited' } }, 429, {
        'retry-after': '12',
      }),
    );

    await expect(
      provider().chat({
        model: 'claude-sonnet-4-5',
        messages: [{ role: 'user', content: 'Hola' }],
      }),
    ).rejects.toMatchObject({
      code: 'AI_RATE_LIMIT',
      retryAfterSeconds: 12,
    });
  });

  it('adds ephemeral cache_control breakpoints and parses cache usage', async () => {
    global.fetch = jest.fn().mockResolvedValue(
      response({
        content: [{ type: 'text', text: 'Hola' }],
        stop_reason: 'end_turn',
        usage: {
          input_tokens: 12,
          output_tokens: 4,
          cache_read_input_tokens: 300,
          cache_creation_input_tokens: 40,
        },
      }),
    );

    const result = await provider().chat({
      model: 'claude-sonnet-4-5',
      messages: [
        { role: 'system', content: 'Sistema estable' },
        { role: 'user', content: 'Hola' },
        { role: 'assistant', content: 'Hola!' },
        { role: 'user', content: 'Siguiente' },
      ],
      tools: [
        {
          name: 'get_accounts',
          description: 'List accounts',
          parameters: { type: 'object', properties: {} },
        },
      ],
      cache: {
        enabled: true,
        ttl: '1h',
        key: 'malet-cache-key',
        sessionId: 'malet-cache-key',
      },
    });

    expect(result.usage).toEqual({
      inputTokens: 12,
      outputTokens: 4,
      totalTokens: 16,
      cachedInputTokens: 300,
      cacheCreationInputTokens: 40,
    });

    const [, init] = (global.fetch as jest.Mock).mock.calls[0];
    const body = JSON.parse(init.body);
    expect(body.system).toEqual([
      {
        type: 'text',
        text: 'Sistema estable',
        cache_control: { type: 'ephemeral', ttl: '1h' },
      },
    ]);
    expect(body.tools[0].cache_control).toEqual({
      type: 'ephemeral',
      ttl: '1h',
    });
    expect(body.messages[1].content[0].cache_control).toEqual({
      type: 'ephemeral',
      ttl: '1h',
    });
  });

  it('lists models from the Anthropic models endpoint', async () => {
    global.fetch = jest.fn().mockResolvedValue(
      response({
        data: [{ id: 'claude-sonnet-4-5', display_name: 'Claude Sonnet 4.5' }],
      }),
    );

    const models = await provider().listModels();
    expect(models).toEqual([
      {
        id: 'claude-sonnet-4-5',
        name: 'Claude Sonnet 4.5',
        supportsTools: true,
      },
    ]);
  });
});
