import { AiRunsService } from 'src/context/ai/application/ai-runs.service';
import type { AiRunEvent } from 'src/context/ai/domain/run-events';

async function* noEvents(): AsyncGenerator<AiRunEvent> {
  return;
}

function runRecord(conversationId: string | null) {
  return {
    id: 'run-1',
    userId: 'user-1',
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

function build(options: { conversation: any } = { conversation: null }) {
  const conversations = {
    get: jest.fn(async (_userId: string, id: string) =>
      options.conversation && options.conversation.id === id
        ? options.conversation
        : null,
    ),
    update: jest.fn(async (_userId: string, id: string, patch: any) => ({
      ...options.conversation,
      ...patch,
      id,
    })),
  };
  const harness = {
    start: jest.fn(async () => ({ runId: 'run-1', events: noEvents() })),
  };
  const runs = {
    get: jest.fn(async () => runRecord('conversation-1')),
  };

  const service = new AiRunsService(
    harness as any,
    { maxHistoryMessages: 20 } as any,
    runs as any,
    { list: jest.fn().mockResolvedValue([]) } as any,
    { listPending: jest.fn().mockResolvedValue([]) } as any,
    conversations as any,
  );

  return { service, conversations, harness, runs };
}

describe('AiRunsService conversations', () => {
  it('links a run to the conversation and auto-titles the first turn', async () => {
    const conversation = {
      id: 'conversation-1',
      userId: 'user-1',
      title: 'Nueva conversación',
      providerConfigId: null,
      model: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastMessageAt: null,
      archivedAt: null,
    };
    const { service, conversations, harness } = build({ conversation });

    const stream = await service.start('user-1', {
      conversationId: 'conversation-1',
      messages: [{ role: 'user', content: '  ¿Cómo van   mis cuentas?  ' }],
    });

    expect(stream.runId).toBe('run-1');
    expect(harness.start).toHaveBeenCalledWith(
      expect.objectContaining({ conversationId: 'conversation-1' }),
    );
    expect(conversations.update).toHaveBeenCalledWith(
      'user-1',
      'conversation-1',
      expect.objectContaining({
        title: '¿Cómo van mis cuentas?',
        lastMessageAt: expect.any(Date),
      }),
    );
  });

  it('inherits the conversation provider and model as defaults', async () => {
    const conversation = {
      id: 'conversation-1',
      userId: 'user-1',
      title: 'Chat',
      providerConfigId: 'config-from-conversation',
      model: 'claude-sonnet-4-5',
      createdAt: new Date(),
      updatedAt: new Date(),
      lastMessageAt: null,
      archivedAt: null,
    };
    const { service, harness } = build({ conversation });

    await service.start('user-1', {
      conversationId: 'conversation-1',
      messages: [{ role: 'user', content: 'hola' }],
    });

    expect(harness.start).toHaveBeenCalledWith(
      expect.objectContaining({
        providerConfigId: 'config-from-conversation',
        model: 'claude-sonnet-4-5',
      }),
    );
  });

  it('rejects a conversation that belongs to another user', async () => {
    const { service, harness } = build({ conversation: null });

    await expect(
      service.start('user-1', {
        conversationId: 'conversation-other',
        messages: [{ role: 'user', content: 'hola' }],
      }),
    ).rejects.toMatchObject({ code: 'AI_CONVERSATION_NOT_FOUND' });
    expect(harness.start).not.toHaveBeenCalled();
  });

  it('includes conversationId in the run detail', async () => {
    const { service } = build();

    const detail = await service.get('user-1', 'run-1');

    expect(detail.state.conversationId).toBe('conversation-1');
  });
});
