import { HarnessService } from 'src/context/ai/application/harness/harness.service';

function fakeProvider(responses: any[]) {
  const chat = jest.fn();
  for (const response of responses) chat.mockResolvedValueOnce(response);
  return {
    provider: {
      kind: 'openai',
      chat,
      listModels: jest.fn(),
      testConnection: jest.fn(),
    },
    chat,
  };
}

function fakeTool(overrides: Record<string, unknown> = {}) {
  return {
    name: 'get_accounts',
    description: 'List accounts',
    scope: 'read',
    schema: { safeParse: (value: unknown) => ({ success: true, data: value }) },
    parameters: { type: 'object', properties: {} },
    execute: jest.fn().mockResolvedValue({ accounts: [{ name: 'Main' }] }),
    ...overrides,
  };
}

function buildHarness(options: {
  responses: any[];
  tool?: any;
  maxSteps?: number;
}) {
  const { provider, chat } = fakeProvider(options.responses);
  const tool = options.tool ?? fakeTool();

  const providers = {
    resolve: jest.fn().mockResolvedValue({
      provider,
      kind: 'openai',
      model: 'test-model',
      configId: null,
      source: 'user',
    }),
  };
  const promptBuilder = {
    build: jest.fn().mockResolvedValue([
      { role: 'system', content: 'system' },
      { role: 'user', content: 'hola' },
    ]),
  };
  const tools = {
    schemas: jest.fn().mockReturnValue([]),
    get: jest
      .fn()
      .mockImplementation((name: string) => (name === tool.name ? tool : null)),
    parseInput: jest.fn().mockImplementation((_tool, input) => input),
  };
  const usage = { record: jest.fn().mockResolvedValue(undefined) };
  const config = { maxToolSteps: options.maxSteps ?? 3 };

  const harness = new HarnessService(
    providers as any,
    promptBuilder as any,
    tools as any,
    usage as any,
    config as any,
  );

  return { harness, chat, tool, usage, promptBuilder };
}

describe('HarnessService', () => {
  it('executes a read tool and returns the final answer', async () => {
    const { harness, chat, tool, usage } = buildHarness({
      responses: [
        {
          text: '',
          toolCalls: [
            { id: 'call-1', name: 'get_accounts', arguments: { take: 5 } },
          ],
          finishReason: 'tool_calls',
          usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
        },
        {
          text: 'Tienes 1 cuenta.',
          toolCalls: [],
          finishReason: 'stop',
          usage: { inputTokens: 8, outputTokens: 7, totalTokens: 15 },
        },
      ],
    });

    const result = await harness.run({
      userId: 'user-1',
      messages: [{ role: 'user', content: 'hola' }],
    });

    expect(result.content).toBe('Tienes 1 cuenta.');
    expect(result.finishReason).toBe('stop');
    expect(result.steps).toHaveLength(1);
    expect(result.steps[0]).toMatchObject({
      name: 'get_accounts',
      status: 'ok',
    });
    expect(result.usage).toEqual({
      inputTokens: 18,
      outputTokens: 12,
      totalTokens: 30,
    });
    expect(tool.execute).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', runId: result.runId }),
      { take: 5 },
    );
    expect(chat).toHaveBeenCalledTimes(2);
    expect(usage.record).toHaveBeenCalledTimes(1);

    const secondMessages = chat.mock.calls[1][0].messages;
    expect(secondMessages.some((message: any) => message.role === 'tool')).toBe(
      true,
    );
  });

  it('reports unknown tools back to the model without failing the run', async () => {
    const { harness, chat, tool } = buildHarness({
      responses: [
        {
          text: '',
          toolCalls: [{ id: 'call-1', name: 'missing_tool', arguments: {} }],
          finishReason: 'tool_calls',
          usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
        },
        {
          text: 'No pude usar esa herramienta.',
          toolCalls: [],
          finishReason: 'stop',
          usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
        },
      ],
    });

    const result = await harness.run({
      userId: 'user-1',
      messages: [{ role: 'user', content: 'hola' }],
    });

    expect(result.steps[0].status).toBe('error');
    expect(result.content).toBe('No pude usar esa herramienta.');
    expect(tool.execute).not.toHaveBeenCalled();
    expect(chat).toHaveBeenCalledTimes(2);
  });

  it('pauses when a write tool needs approval', async () => {
    const tool = fakeTool({ scope: 'write' });
    const { harness, chat } = buildHarness({
      responses: [
        {
          text: 'Voy a pausar la suscripción.',
          toolCalls: [{ id: 'call-1', name: 'get_accounts', arguments: {} }],
          finishReason: 'tool_calls',
          usage: { inputTokens: 2, outputTokens: 2, totalTokens: 4 },
        },
      ],
      tool,
    });

    const result = await harness.run({
      userId: 'user-1',
      messages: [{ role: 'user', content: 'pausa' }],
    });

    expect(result.finishReason).toBe('approval_required');
    expect(result.pendingApprovals).toEqual([
      { id: 'call-1', name: 'get_accounts', arguments: {} },
    ]);
    expect(tool.execute).not.toHaveBeenCalled();
    expect(chat).toHaveBeenCalledTimes(1);
  });

  it('stops after the configured max steps', async () => {
    const { harness, chat } = buildHarness({
      maxSteps: 2,
      responses: [
        {
          text: '',
          toolCalls: [{ id: 'call-1', name: 'get_accounts', arguments: {} }],
          finishReason: 'tool_calls',
          usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
        },
        {
          text: '',
          toolCalls: [{ id: 'call-2', name: 'get_accounts', arguments: {} }],
          finishReason: 'tool_calls',
          usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
        },
      ],
    });

    const result = await harness.run({
      userId: 'user-1',
      messages: [{ role: 'user', content: 'loop' }],
    });

    expect(result.finishReason).toBe('length');
    expect(result.content).toContain('límite de pasos');
    expect(chat).toHaveBeenCalledTimes(2);
  });
});
