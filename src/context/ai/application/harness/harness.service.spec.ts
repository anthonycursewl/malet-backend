import { HarnessService } from 'src/context/ai/application/harness/harness.service';

function fakeRepositories() {
  const runs = new Map<string, any>();
  const messages: any[] = [];
  const approvals: any[] = [];

  const runRepository = {
    create: jest.fn(async (input: any) => {
      const record = {
        ...input,
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        toolCalls: 0,
        finishReason: null,
        errorCode: null,
        errorMessage: null,
        steps: [],
        events: [],
        createdAt: new Date(),
        updatedAt: new Date(),
        completedAt: null,
      };
      runs.set(record.id, record);
      return record;
    }),
    get: jest.fn(async (userId: string, runId: string) => {
      const run = runs.get(runId);
      return run && run.userId === userId ? run : null;
    }),
    update: jest.fn(async (_userId: string, runId: string, patch: any) => {
      const run = { ...runs.get(runId), ...patch, updatedAt: new Date() };
      runs.set(runId, run);
      return run;
    }),
    appendEvents: jest.fn(
      async (_userId: string, runId: string, events: any[]) => {
        const run = runs.get(runId);
        run.events.push(...events);
      },
    ),
    getEvents: jest.fn(async (_userId: string, runId: string) => {
      return runs.get(runId)?.events ?? [];
    }),
  };

  const messageRepository = {
    append: jest.fn(async (input: any) => {
      const record = {
        ...input,
        id: `message-${messages.length + 1}`,
        content: input.content ?? null,
        reasoning: input.reasoning ?? null,
        toolCallId: input.toolCallId ?? null,
        toolCalls: input.toolCalls ?? null,
        name: input.name ?? null,
        createdAt: new Date(),
      };
      messages.push(record);
      return record;
    }),
    list: jest.fn(async () => messages),
    nextSequence: jest.fn(async () => messages.length + 1),
  };

  const approvalRepository = {
    create: jest.fn(async (input: any) => {
      const record = {
        ...input,
        id: `approval-${approvals.length + 1}`,
        status: 'pending',
        decision: null,
        reason: null,
        result: null,
        error: null,
        createdAt: new Date(),
        decidedAt: null,
        executedAt: null,
      };
      approvals.push(record);
      return record;
    }),
    get: jest.fn(async (_userId: string, runId: string, id: string) => {
      return (
        approvals.find(
          (approval) => approval.id === id && approval.runId === runId,
        ) ?? null
      );
    }),
    listByRun: jest.fn(async (_userId: string, runId: string) =>
      approvals.filter((approval) => approval.runId === runId),
    ),
    listPending: jest.fn(async (_userId: string, runId: string) =>
      approvals.filter(
        (approval) => approval.runId === runId && approval.status === 'pending',
      ),
    ),
    decide: jest.fn(
      async (
        _userId: string,
        _runId: string,
        id: string,
        decision: 'approve' | 'reject',
        reason?: string,
      ) => {
        const approval = approvals.find((item) => item.id === id);
        approval.status = decision === 'approve' ? 'approved' : 'rejected';
        approval.decision = decision;
        approval.reason = reason ?? null;
        approval.decidedAt = new Date();
        return approval;
      },
    ),
    markExecuted: jest.fn(
      async (
        _userId: string,
        _runId: string,
        id: string,
        result: unknown,
        error?: string,
      ) => {
        const approval = approvals.find((item) => item.id === id);
        approval.result = result;
        approval.error = error ?? null;
        approval.executedAt = new Date();
        return approval;
      },
    ),
  };

  return {
    runs,
    messages,
    approvals,
    runRepository,
    messageRepository,
    approvalRepository,
  };
}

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
  const repositories = fakeRepositories();

  const harness = new HarnessService(
    providers as any,
    promptBuilder as any,
    tools as any,
    usage as any,
    config as any,
    repositories.runRepository as any,
    repositories.messageRepository as any,
    repositories.approvalRepository as any,
  );

  return {
    harness,
    chat,
    tool,
    usage,
    promptBuilder,
    repositories,
  };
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
