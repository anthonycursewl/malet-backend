import type { Request, Response } from 'express';
import { AiRunsController } from 'src/context/ai/infrastructure/adapters/controllers/ai-runs.controller';
import type { AiRunEvent } from 'src/context/ai/domain/run-events';
import type { AiRunsUseCase } from 'src/context/ai/domain/ports/in/ai-runs.usecase';

function fakeResponse() {
  const chunks: string[] = [];
  const headers = new Map<string, unknown>();
  const response = {
    statusCode: 200,
    headersSent: false,
    writableEnded: false,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    setHeader(name: string, value: unknown) {
      headers.set(name, value);
      return this;
    },
    flushHeaders() {
      this.headersSent = true;
    },
    write(chunk: string) {
      chunks.push(chunk);
      return true;
    },
    json(body: unknown) {
      this.body = body;
      this.writableEnded = true;
      return this;
    },
    end() {
      this.writableEnded = true;
      return this;
    },
    on() {
      return this;
    },
  };
  return { response, chunks, headers };
}

async function* eventStream(): AsyncGenerator<AiRunEvent> {
  yield {
    type: 'run.started',
    runId: 'run-1',
    createdAt: new Date().toISOString(),
    status: 'running',
    provider: 'openai',
    format: 'openai',
    model: 'test-model',
  };
  yield {
    type: 'run.completed',
    runId: 'run-1',
    createdAt: new Date().toISOString(),
    status: 'completed',
    finishReason: 'stop',
    content: 'Hola',
    usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
    steps: [],
  };
}

describe('AiRunsController SSE', () => {
  it('streams events with no-store and keepalive-compatible headers', async () => {
    const runs = {
      start: jest.fn().mockResolvedValue({
        runId: 'run-1',
        events: eventStream(),
      }),
    } as unknown as AiRunsUseCase;

    const controller = new AiRunsController(runs);
    const { response, chunks, headers } = fakeResponse();
    const request = {
      headers: { accept: 'text/event-stream' },
    } as unknown as Request;

    await controller.create(
      { userId: 'user-1' },
      {
        messages: [{ role: 'user', content: 'hola' }],
        stream: true,
      },
      request,
      response as unknown as Response,
    );

    expect(headers.get('Content-Type')).toContain('text/event-stream');
    expect(headers.get('Cache-Control')).toBe('no-store');
    expect(response.writableEnded).toBe(true);
    expect(chunks.join('')).toContain('event: run.started');
    expect(chunks.join('')).toContain('event: run.completed');
    expect(runs.start).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        messages: [{ role: 'user', content: 'hola' }],
        signal: expect.any(AbortSignal),
      }),
    );
  });
});
