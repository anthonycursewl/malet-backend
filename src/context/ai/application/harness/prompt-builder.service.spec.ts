import { PromptBuilderService } from 'src/context/ai/application/harness/prompt-builder.service';
import { aiCacheKey } from 'src/context/ai/application/harness/ai-cache';
import type { HarnessRunInput } from 'src/context/ai/domain/types';

function account(name: string) {
  return {
    getName: () => name,
    getBalance: () => 100,
    getCurrency: () => 'USD',
  };
}

function buildPromptBuilder(accounts: string[]) {
  return new PromptBuilderService(
    {
      getAllAccounts: jest.fn().mockResolvedValue(accounts.map(account)),
    } as any,
    {
      list: jest.fn().mockResolvedValue([]),
      upcoming: jest.fn().mockResolvedValue([]),
    } as any,
    {
      list: jest.fn().mockResolvedValue([]),
    } as any,
    {
      list: jest.fn().mockReturnValue([
        {
          name: 'get_accounts',
          description: 'Lista cuentas',
          parameters: { type: 'object' },
        },
      ]),
    } as any,
    { maxContextChars: 8_000 } as any,
  );
}

function input(): HarnessRunInput {
  return {
    userId: 'user-1',
    messages: [
      { role: 'user', content: '¿Cuánto tengo?' },
      { role: 'assistant', content: 'Déjame revisar.' },
      { role: 'user', content: '¿Y ahora?' },
    ],
  };
}

describe('PromptBuilderService prefix caching', () => {
  it('keeps the static system prefix byte-stable across dynamic context', async () => {
    const first = await buildPromptBuilder(['Cuenta A']).build(input());
    const second = await buildPromptBuilder(['Cuenta B']).build(input());

    expect(first[0]).toEqual({ role: 'system', content: first[0].content });
    expect(first[0].content).toBe(second[0].content);
    expect(first[0].content).toContain('get_accounts');
    expect(first[0].content).not.toContain('Cuenta A');
    expect(first[0].content).not.toContain('Cuenta B');
  });

  it('inserts live context as a separate user message before the last turn', async () => {
    const messages = await buildPromptBuilder(['Cuenta A']).build(input());

    const contextIndex = messages.findIndex(
      (message) => message.role === 'user' && message.name === 'ai_context',
    );
    expect(contextIndex).toBe(messages.length - 2);
    expect(messages[contextIndex].content).toContain('Cuenta A');
    expect(messages[messages.length - 1]).toEqual({
      role: 'user',
      content: '¿Y ahora?',
    });
  });
});

describe('aiCacheKey', () => {
  const identity = {
    userId: 'user-1',
    provider: 'openai' as const,
    format: 'openai' as const,
    providerConfigId: 'config-1',
    model: 'gpt-4.1-mini',
  };

  it('is stable for the same identity and scopes by conversation', () => {
    const base = aiCacheKey(identity);
    expect(aiCacheKey(identity)).toBe(base);
    expect(aiCacheKey({ ...identity, conversationId: 'conv-1' })).toBe(
      aiCacheKey({ ...identity, conversationId: 'conv-1' }),
    );
    expect(aiCacheKey({ ...identity, conversationId: 'conv-1' })).not.toBe(
      aiCacheKey({ ...identity, conversationId: 'conv-2' }),
    );
    expect(aiCacheKey({ ...identity, model: 'gpt-4.1' })).not.toBe(base);
  });
});
