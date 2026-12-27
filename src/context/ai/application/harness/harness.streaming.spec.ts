import { HarnessService } from 'src/context/ai/application/harness/harness.service';
import type { AiRunEvent } from 'src/context/ai/domain/run-events';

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
        runs.get(runId).events.push(...events);
      },
    ),
    getEvents: jest.fn(
      async (_userId: string, runId: string) => runs.get(runId)?.events ?? [],
    ),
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
    get: jest.fn(
      async (_userId: string, runId: string, id: string) =>
        approvals.find(
          (approval) => approval.id === id && approval.runId === runId,
        ) ?? null,
    ),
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

function buildHarness(options: {
  responses: any[];
  tool?: any;
  chat?: jest.Mock;
}) {
  const chat = options.chat ?? jest.fn();
  if (!options.chat) {
    for (const response of options.responses) {
      chat.mockResolvedValueOnce(response);
    }
  }

  const tool = options.tool ?? {
    name: 'pause_subscription',
    description: 'Pause subscription',
    scope: 'write',
    schema: {
      safeParse: (value: unknown) => ({ success: true, data: value }),
    },
    parameters: { type: 'object', properties: {} },
    execute: jest.fn().mockResolvedValue({ paused: true }),
  };

  const provider = {
    kind: 'openai',
    chat,
    listModels: jest.fn(),
    testConnection: jest.fn(),
  };

  const repositories = fakeRepositories();
  const usage = { record: jest.fn().mockResolvedValue(undefined) };

  const harness = new HarnessService(
    {
      resolve: jest.fn().mockResolvedValue({
        provider,
        kind: 'openai',
        format: 'openai',
        model: 'test-model',
        configId: null,
        source: 'user',
      }),
    } as any,
    {
      build: jest.fn().mockResolvedValue([
        { role: 'system', content: 'system' },
        { role: 'user', content: 'pausa' },
      ]),
    } as any,
    {
      schemas: jest.fn().mockReturnValue([]),
      get: jest.fn((name: string) => (name === tool.name ? tool : null)),
      parseInput: jest.fn((_tool, input) => input),
    } as any,
    usage as any,
    { maxToolSteps: 3 } as any,
    repositories.runRepository as any,
    repositories.messageRepository as any,
    repositories.approvalRepository as any,
  );

  return { harness, chat, tool, usage, repositories };
}

async function collect(
  events: AsyncGenerator<AiRunEvent, any>,
): Promise<{ events: AiRunEvent[]; result: any }> {
  const collected: AiRunEvent[] = [];
  let next = await events.next();
  while (!next.done) {
    collected.push(next.value);
    next = await events.next();
  }
  return { events: collected, result: next.value };
}

function writeToolResponse() {
  return {
    text: 'Voy a pausar la suscripción.',
    toolCalls: [
      { id: 'call-1', name: 'pause_subscription', arguments: { id: 'sub-1' } },
    ],
    finishReason: 'tool_calls',
    usage: { inputTokens: 2, outputTokens: 2, totalTokens: 4 },
  };
}

function finalResponse(text = 'Listo.') {
  return {
    text,
    toolCalls: [],
    finishReason: 'stop',
    usage: { inputTokens: 3, outputTokens: 3, totalTokens: 6 },
  };
}

describe('HarnessService streaming and persistence', () => {
  it('emits normalized events and persists messages, state and events', async () => {
    const { harness, repositories } = buildHarness({
      responses: [finalResponse('Tienes 1 cuenta.')],
      tool: {
        name: 'get_accounts',
        description: 'List accounts',
        scope: 'read',
        schema: {
          safeParse: (value: unknown) => ({ success: true, data: value }),
        },
        parameters: { type: 'object', properties: {} },
        execute: jest.fn(),
      },
    });

    const stream = await harness.start({
      userId: 'user-1',
      messages: [{ role: 'user', content: 'hola' }],
    });
    const { events, result } = await collect(stream.events);

    expect(events.map((event) => event.type)).toEqual([
      'run.started',
      'text.delta',
      'run.completed',
    ]);
    expect(result.finishReason).toBe('stop');

    const run = repositories.runs.get(stream.runId) as any;
    expect(run.status).toBe('completed');
    expect(run.events).toHaveLength(3);
    expect(run.total_tokens).toBeUndefined();
    expect(run.usage).toEqual({
      inputTokens: 3,
      outputTokens: 3,
      totalTokens: 6,
    });
    expect(repositories.messages.map((message) => message.role)).toEqual([
      'system',
      'user',
      'assistant',
    ]);
  });

  it('pauses on a write tool and resumes after approval', async () => {
    const { harness, tool, repositories } = buildHarness({
      responses: [writeToolResponse(), finalResponse('Suscripción pausada.')],
    });

    const first = await harness.start({
      userId: 'user-1',
      messages: [{ role: 'user', content: 'pausa' }],
    });
    const paused = await collect(first.events);

    expect(paused.events.map((event) => event.type)).toEqual([
      'run.started',
      'text.delta',
      'tool.approval_required',
    ]);
    expect(paused.result.finishReason).toBe('approval_required');
    expect(paused.result.pendingApprovals).toEqual([
      { id: 'call-1', name: 'pause_subscription', arguments: { id: 'sub-1' } },
    ]);
    expect(tool.execute).not.toHaveBeenCalled();
    expect(repositories.runs.get(first.runId)?.status).toBe(
      'awaiting_approval',
    );

    const approval = repositories.approvals[0];
    const resumed = await harness.resume({
      userId: 'user-1',
      runId: first.runId,
      approvalId: approval.id,
      decision: 'approve',
    });
    const completed = await collect(resumed.events);

    expect(completed.events.map((event) => event.type)).toEqual([
      'tool.started',
      'tool.completed',
      'text.delta',
      'run.completed',
    ]);
    expect(tool.execute).toHaveBeenCalledTimes(1);
    expect(approval.status).toBe('approved');
    expect(approval.executedAt).toBeTruthy();
    expect(repositories.runs.get(first.runId)?.status).toBe('completed');
  });

  it('returns a rejection tool result and continues the loop', async () => {
    const { harness, tool, repositories } = buildHarness({
      responses: [writeToolResponse(), finalResponse('No hice cambios.')],
    });

    const first = await harness.start({
      userId: 'user-1',
      messages: [{ role: 'user', content: 'pausa' }],
    });
    await collect(first.events);

    const approval = repositories.approvals[0];
    const resumed = await harness.resume({
      userId: 'user-1',
      runId: first.runId,
      approvalId: approval.id,
      decision: 'reject',
      reason: 'No quiero pausarla',
    });
    const completed = await collect(resumed.events);

    expect(tool.execute).not.toHaveBeenCalled();
    expect(approval.status).toBe('rejected');
    expect(completed.events.map((event) => event.type)).toContain(
      'run.completed',
    );
    const toolMessage = repositories.messages.find(
      (message) => message.role === 'tool',
    );
    expect(JSON.parse(toolMessage.content)).toMatchObject({
      rejected: true,
    });
  });

  it('cancels an active run through the abort signal', async () => {
    const controller = new AbortController();
    const { harness, repositories } = buildHarness({
      responses: [],
      chat: jest.fn(),
    });

    const stream = await harness.start({
      userId: 'user-1',
      messages: [{ role: 'user', content: 'loop' }],
      signal: controller.signal,
    });

    const iterator = stream.events;
    const first = await iterator.next();
    expect(first.done).toBe(false);
    controller.abort();

    const collected: AiRunEvent[] = [];
    let next = await iterator.next();
    while (!next.done) {
      collected.push(next.value as AiRunEvent);
      next = await iterator.next();
    }

    expect(collected.map((event) => event.type)).toContain('run.cancelled');
    expect(repositories.runs.get(stream.runId)?.status).toBe('cancelled');
  });
});
