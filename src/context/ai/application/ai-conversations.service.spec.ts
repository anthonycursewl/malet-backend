import { AiConversationsService } from 'src/context/ai/application/ai-conversations.service';
import { DEFAULT_CONVERSATION_TITLE } from 'src/context/ai/domain/conversation';

function fakeConversationRepository() {
  const rows = new Map<string, any>();
  let sequence = 0;

  return {
    rows,
    create: jest.fn(async (input: any) => {
      const row = {
        id: `conversation-${++sequence}`,
        userId: input.userId,
        title: input.title,
        providerConfigId: input.providerConfigId,
        model: input.model,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
        lastMessageAt: null,
        archivedAt: null,
      };
      rows.set(row.id, row);
      return row;
    }),
    get: jest.fn(async (userId: string, id: string) => {
      const row = rows.get(id);
      return row && row.userId === userId ? row : null;
    }),
    list: jest.fn(async (userId: string, input: any = {}) =>
      [...rows.values()].filter(
        (row) =>
          row.userId === userId &&
          (input.includeArchived || row.archivedAt === null),
      ),
    ),
    update: jest.fn(async (userId: string, id: string, patch: any) => {
      const row = rows.get(id);
      if (!row || row.userId !== userId) return null;
      const next = { ...row, ...patch, updatedAt: new Date() };
      rows.set(id, next);
      return next;
    }),
    delete: jest.fn(async (userId: string, id: string) => {
      const row = rows.get(id);
      if (!row || row.userId !== userId) return false;
      rows.delete(id);
      return true;
    }),
  };
}

function run(id: string, conversationId: string, userId: string) {
  return {
    id,
    userId,
    conversationId,
    status: 'completed',
    provider: 'openai',
    format: 'openai',
    model: 'gpt-4.1-mini',
    providerConfigId: null,
    locale: null,
    temperature: null,
    maxTokens: null,
    usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
    toolCalls: 0,
    finishReason: 'stop',
    errorCode: null,
    errorMessage: null,
    steps: [],
    events: [],
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    completedAt: new Date('2026-01-01T00:00:00.000Z'),
  };
}

function message(id: string, runId: string, sequence: number, content: string) {
  return {
    id,
    runId,
    userId: 'user-1',
    sequence,
    role: 'user',
    content,
    reasoning: null,
    toolCallId: null,
    toolCalls: null,
    name: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  };
}

function build() {
  const conversations = fakeConversationRepository();
  const runs = [
    run('run-1', 'conversation-1', 'user-1'),
    run('run-2', 'conversation-1', 'user-1'),
  ];
  const runRepository = {
    listByConversation: jest.fn(
      async (userId: string, conversationId: string) =>
        runs.filter(
          (item) =>
            item.userId === userId && item.conversationId === conversationId,
        ),
    ),
  };
  const messageRepository = {
    list: jest.fn(async (_userId: string, runId: string) =>
      runId === 'run-1'
        ? [message('m-1', runId, 1, 'hola')]
        : [message('m-2', runId, 1, 'mundo')],
    ),
  };

  const service = new AiConversationsService(
    conversations as any,
    runRepository as any,
    messageRepository as any,
  );

  return { service, conversations, runRepository, messageRepository };
}

describe('AiConversationsService', () => {
  it('creates a conversation with a default title and scoped model', async () => {
    const { service } = build();

    const created = await service.create('user-1', {
      providerConfigId: 'config-1',
      model: 'gpt-4.1-mini',
    });

    expect(created.title).toBe(DEFAULT_CONVERSATION_TITLE);
    expect(created.providerConfigId).toBe('config-1');
    expect(created.model).toBe('gpt-4.1-mini');
  });

  it('lists only conversations owned by the user', async () => {
    const { service, conversations } = build();
    await service.create('user-1', { title: 'Mía' });
    await service.create('user-2', { title: 'Ajena' });

    const list = await service.list('user-1');

    expect(list.map((item) => item.title)).toEqual(['Mía']);
    expect(conversations.list).toHaveBeenCalledWith('user-1', {
      includeArchived: undefined,
      limit: undefined,
    });
  });

  it('isolates reads, updates and deletes by ownership', async () => {
    const { service } = build();
    const created = await service.create('user-1', { title: 'Privada' });

    await expect(service.get('user-2', created.id)).rejects.toMatchObject({
      code: 'AI_CONVERSATION_NOT_FOUND',
    });
    await expect(
      service.update('user-2', created.id, { title: 'Hack' }),
    ).rejects.toMatchObject({ code: 'AI_CONVERSATION_NOT_FOUND' });
    await expect(service.delete('user-2', created.id)).rejects.toMatchObject({
      code: 'AI_CONVERSATION_NOT_FOUND',
    });
  });

  it('groups runs in order and flattens their messages', async () => {
    const { service, conversations, runRepository } = build();
    conversations.rows.set('conversation-1', {
      id: 'conversation-1',
      userId: 'user-1',
      title: 'Chat',
      providerConfigId: null,
      model: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      lastMessageAt: null,
      archivedAt: null,
    });

    const loaded = await service.get('user-1', 'conversation-1');
    expect(runRepository.listByConversation).toHaveBeenCalledWith(
      'user-1',
      'conversation-1',
    );
    expect(loaded.runs.map((entry) => entry.run.id)).toEqual([
      'run-1',
      'run-2',
    ]);
    expect(loaded.messages.map((item) => item.content)).toEqual([
      'hola',
      'mundo',
    ]);
  });

  it('updates the title and archive state', async () => {
    const { service } = build();
    const created = await service.create('user-1', { title: 'Viejo' });

    const updated = await service.update('user-1', created.id, {
      title: '  Nuevo   título  ',
      archived: true,
    });

    expect(updated.title).toBe('Nuevo título');
    expect(updated.archivedAt).toBeTruthy();

    const restored = await service.update('user-1', created.id, {
      archived: false,
    });
    expect(restored.archivedAt).toBeNull();
  });
});
