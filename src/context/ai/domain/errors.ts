export type AiErrorCode =
  | 'AI_NOT_CONFIGURED'
  | 'AI_AUTH_FAILED'
  | 'AI_RATE_LIMIT'
  | 'AI_BAD_REQUEST'
  | 'AI_CONTENT_FILTERED'
  | 'AI_UNAVAILABLE'
  | 'AI_TOOL_NOT_FOUND'
  | 'AI_TOOL_FAILED'
  | 'AI_MAX_STEPS'
  | 'AI_RUN_NOT_FOUND'
  | 'AI_APPROVAL_NOT_FOUND'
  | 'AI_CONVERSATION_NOT_FOUND'
  | 'AI_RUN_STATE';

/**
 * Error de dominio del harness. La capa HTTP decide el status; los adapters
 * solo traducen fallos del proveedor a este tipo.
 */
export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'AiError';
  }
}
