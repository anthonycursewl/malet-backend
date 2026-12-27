import { OpenAiCompatibleProvider } from 'src/context/ai/infrastructure/providers/openai-compatible.provider';
import type { AiProviderKind } from 'src/context/ai/domain/types';

function response(body: unknown) {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    text: async () => JSON.stringify(body),
  } as any;
}

function provider(kind: AiProviderKind, baseUrl = 'https://api.test/v1') {
  return new OpenAiCompatibleProvider({
    kind,
    format: 'openai',
    apiKey: 'sk-test',
    baseUrl,
    model: 'test-model',
  });
}

function chatResponse(usage: Record<string, unknown>) {
  return response({
    choices: [
      {
        message: { content: 'Hola' },
        finish_reason: 'stop',
      },
    ],
    usage,
  });
}

describe('OpenAiCompatibleProvider prompt caching', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('sends a stable prompt_cache_key and parses cached usage', async () => {
    global.fetch = jest.fn().mockResolvedValue(
      chatResponse({
        prompt_tokens: 100,
        completion_tokens: 10,
        total_tokens: 110,
        prompt_tokens_details: { cached_tokens: 80, cache_write_tokens: 5 },
      }),
    );

    const result = await provider('openai').chat({
      model: 'gpt-4.1-mini',
      messages: [{ role: 'user', content: 'Hola' }],
      cache: {
        enabled: true,
        ttl: '5m',
        key: 'malet-cache-key',
        sessionId: 'malet-cache-key',
      },
    });

    const [, init] = (global.fetch as jest.Mock).mock.calls[0];
    const body = JSON.parse(init.body);
    expect(body.prompt_cache_key).toBe('malet-cache-key');
    expect(body.session_id).toBeUndefined();
    expect(result.usage).toEqual({
      inputTokens: 100,
      outputTokens: 10,
      totalTokens: 110,
      cachedInputTokens: 80,
      cacheCreationInputTokens: 5,
    });
  });

  it('adds session_id for OpenRouter sticky routing', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(
        chatResponse({ prompt_tokens: 20, completion_tokens: 5 }),
      );

    await provider('openrouter', 'https://openrouter.ai/api/v1').chat({
      model: 'anthropic/claude-sonnet-4.5',
      messages: [{ role: 'user', content: 'Hola' }],
      cache: {
        enabled: true,
        ttl: '5m',
        key: 'session-key',
        sessionId: 'session-key',
      },
    });

    const [, init] = (global.fetch as jest.Mock).mock.calls[0];
    const body = JSON.parse(init.body);
    expect(body.prompt_cache_key).toBe('session-key');
    expect(body.session_id).toBe('session-key');
  });

  it('keeps implicit caching for Gemini without adding cache keys', async () => {
    global.fetch = jest.fn().mockResolvedValue(
      chatResponse({
        prompt_tokens: 50,
        completion_tokens: 5,
        prompt_tokens_details: { cached_tokens: 30 },
      }),
    );

    const result = await provider(
      'gemini',
      'https://generativelanguage.googleapis.com/v1beta/openai',
    ).chat({
      model: 'gemini-2.5-flash',
      messages: [{ role: 'user', content: 'Hola' }],
      cache: { enabled: true, ttl: '5m', key: 'key', sessionId: 'key' },
    });

    const [, init] = (global.fetch as jest.Mock).mock.calls[0];
    const body = JSON.parse(init.body);
    expect(body.prompt_cache_key).toBeUndefined();
    expect(body.session_id).toBeUndefined();
    expect(result.usage.cachedInputTokens).toBe(30);
  });
});
