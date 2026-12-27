import type { AiProviderKind } from 'src/context/ai/domain/types';

/**
 * OpenCode expone dos superficies distintas:
 * - `opencode`: OpenCode Models (API), se cobra contra el saldo del workspace.
 * - `opencode-go`: OpenCode Go (suscripción), consume la allowance mensual.
 * Cada una tiene su propio catálogo y su propia URL base.
 */
const OPENCODE_MODELS_URLS: Partial<Record<AiProviderKind, string>> = {
  opencode: 'https://opencode.ai/inference/v1/models',
  'opencode-go': 'https://opencode.ai/inference/go/v1/models',
};

export function isOpenCodeKind(kind: AiProviderKind): boolean {
  return kind === 'opencode' || kind === 'opencode-go';
}

export function providerModelsUrl(
  kind: AiProviderKind,
  baseUrl: string,
): string {
  return OPENCODE_MODELS_URLS[kind] ?? `${baseUrl.replace(/\/+$/, '')}/models`;
}

export function openCodeHeaders(
  kind: AiProviderKind,
  sessionId?: string,
): Record<string, string> {
  if (!isOpenCodeKind(kind)) return {};
  return {
    'User-Agent': 'Malet-Agent/1.0',
    ...(kind === 'opencode-go' && sessionId
      ? { 'x-opencode-session': sessionId }
      : {}),
  };
}
