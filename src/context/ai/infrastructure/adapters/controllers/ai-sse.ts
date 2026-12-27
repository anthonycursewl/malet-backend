import type { Response } from 'express';
import type { AiRunEvent } from 'src/context/ai/domain/run-events';

/**
 * Prepara una respuesta SSE. `Cache-Control: no-store` es obligatorio: los
 * eventos pueden contener datos financieros y no deben cachearse.
 */
export function openSseStream(res: Response): void {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
}

export function writeSseEvent(res: Response, event: AiRunEvent): void {
  if (res.writableEnded) return;
  res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
}

export function writeSseComment(res: Response, comment = 'keepalive'): void {
  if (res.writableEnded) return;
  res.write(`: ${comment}\n\n`);
}
