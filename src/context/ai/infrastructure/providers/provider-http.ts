import { AiError } from 'src/context/ai/domain/errors';

const DEFAULT_TIMEOUT_MS = 60_000;

export interface ProviderHttpRequest {
  url: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export function parseJsonObject(value: unknown): Record<string, unknown> {
  if (!value) return {};
  if (typeof value === 'object') return value as Record<string, unknown>;
  if (typeof value !== 'string') return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function parseRetryAfter(value: string | null): number {
  if (!value) return 60;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 60;
}

export async function requestProviderJson(
  request: ProviderHttpRequest,
): Promise<any> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    request.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );
  const onAbort = () => controller.abort();

  if (request.signal) {
    if (request.signal.aborted) controller.abort();
    else request.signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    const response = await fetch(request.url, {
      method: request.method ?? 'GET',
      ...(request.body !== undefined
        ? { body: JSON.stringify(request.body) }
        : {}),
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...request.headers,
      },
      signal: controller.signal,
    });

    const data = await parseBody(response);
    if (!response.ok) {
      throw toAiError(
        response.status,
        data,
        response.headers.get('retry-after'),
      );
    }
    return data;
  } catch (error) {
    if (error instanceof AiError) throw error;
    if ((error as Error)?.name === 'AbortError') {
      throw new AiError(
        'AI_UNAVAILABLE',
        'La solicitud al proveedor de IA tardó demasiado.',
      );
    }
    throw new AiError(
      'AI_UNAVAILABLE',
      `No se pudo conectar con el proveedor de IA: ${
        (error as Error)?.message ?? 'error desconocido'
      }`,
    );
  } finally {
    clearTimeout(timeout);
    request.signal?.removeEventListener('abort', onAbort);
  }
}

export function toAiError(
  status: number,
  data: any,
  retryAfter: string | null = null,
): AiError {
  const message =
    data?.error?.message ??
    data?.message ??
    data?.raw ??
    `Proveedor de IA respondió ${status}`;

  if (status === 401 || status === 403) {
    const detail =
      typeof message === 'string' &&
      message.trim() &&
      !message.startsWith('Proveedor de IA')
        ? `: ${message}`
        : '';
    return new AiError(
      'AI_AUTH_FAILED',
      `La API key del proveedor no es válida o no tiene permisos${detail}.`,
    );
  }
  if (status === 429) {
    return new AiError(
      'AI_RATE_LIMIT',
      'El proveedor de IA limitó las solicitudes. Espera un momento.',
      parseRetryAfter(retryAfter),
    );
  }
  if (status === 400 || status === 422) {
    return new AiError('AI_BAD_REQUEST', String(message));
  }
  return new AiError('AI_UNAVAILABLE', String(message));
}

async function parseBody(response: Response): Promise<any> {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}
