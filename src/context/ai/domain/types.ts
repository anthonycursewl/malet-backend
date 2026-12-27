/** Tipos del core del harness de IA. No dependen de Nest ni de Prisma. */

export const AI_PROVIDER_KINDS = [
  'openai-compatible',
  'openai',
  'gemini',
  'anthropic',
  'openrouter',
  'opencode',
  'opencode-go',
  'groq',
  'ollama',
  'custom',
] as const;

export type AiProviderKind = (typeof AI_PROVIDER_KINDS)[number];

export const AI_API_FORMATS = ['openai', 'anthropic'] as const;

export type AiApiFormat = (typeof AI_API_FORMATS)[number];

export function isAiProviderKind(value: string): value is AiProviderKind {
  return (AI_PROVIDER_KINDS as readonly string[]).includes(value);
}

export function isAiApiFormat(value: string): value is AiApiFormat {
  return (AI_API_FORMATS as readonly string[]).includes(value);
}

export type AiFinishReason =
  | 'stop'
  | 'tool_calls'
  | 'length'
  | 'content_filter'
  | 'approval_required'
  | 'cancelled'
  | 'error';

export type JsonSchema = Record<string, unknown>;

export interface AiToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export type AiMessage =
  | { role: 'system' | 'user'; content: string; name?: string }
  | { role: 'assistant'; content: string; toolCalls?: AiToolCall[] }
  | { role: 'tool'; toolCallId: string; content: string };

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  /** Tokens servidos desde la caché de prompt (cache read / hit). */
  cachedInputTokens?: number;
  /** Tokens escritos en la caché de prompt (Anthropic cache_creation). */
  cacheCreationInputTokens?: number;
}

/** TTL soportado por los breakpoints de caché de Anthropic. */
export type AiCacheTtl = '5m' | '1h';

/**
 * Directiva de caché de prompt independiente del proveedor. El harness la
 * calcula una vez por corrida y cada adapter decide cómo materializarla.
 */
export interface AiCacheDirective {
  enabled: boolean;
  ttl?: AiCacheTtl;
  /** Clave estable para enrutamiento y prefijos (OpenAI/OpenRouter). */
  key: string;
  /** Id de sesión pegajosa (OpenRouter). */
  sessionId?: string;
}

export interface AiModelInfo {
  id: string;
  name?: string;
  contextWindow?: number;
  maxOutputTokens?: number;
  supportsTools?: boolean;
  reasoning?: boolean;
  vision?: boolean;
}

export interface AiToolSchema {
  name: string;
  description: string;
  parameters: JsonSchema;
}

export interface LlmRequest {
  model: string;
  messages: AiMessage[];
  tools?: AiToolSchema[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  /** Caché de prompt opcional; los adapters que no la soportan la ignoran. */
  cache?: AiCacheDirective;
}

export interface LlmResponse {
  text: string;
  /** Razonamiento opcional que algunos modelos exponen por separado. */
  reasoning?: string;
  toolCalls: AiToolCall[];
  finishReason: AiFinishReason;
  usage: AiUsage;
  raw?: unknown;
}

export interface AiProviderRuntimeConfig {
  kind: AiProviderKind;
  format: AiApiFormat;
  apiKey: string;
  baseUrl: string;
  model: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export interface EncryptedSecret {
  ciphertext: string;
  iv: string;
  tag: string;
  last4: string;
}

export interface AiProviderConfig {
  id: string;
  userId: string;
  provider: AiProviderKind;
  format: AiApiFormat;
  label: string;
  model: string;
  baseUrl: string | null;
  isDefault: boolean;
  apiKeyLast4: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AiProviderConfigWithSecret extends AiProviderConfig {
  secret: EncryptedSecret;
}

export interface AiProviderCatalogItem {
  kind: AiProviderKind;
  label: string;
  description: string;
  formats: AiApiFormat[];
  defaultFormat: AiApiFormat;
  baseUrls: Partial<Record<AiApiFormat, string>>;
  defaultBaseUrl: string;
  defaultModel: string;
  defaultModels?: Partial<Record<AiApiFormat, string>>;
  docsUrl: string;
  requiresBaseUrl?: boolean;
  supportsTools: boolean;
}

export interface AiProviderTestResult {
  ok: boolean;
  models?: AiModelInfo[];
  error?: string;
}

export interface HarnessToolStep {
  type: 'tool';
  name: string;
  status: 'ok' | 'error';
  durationMs: number;
  input?: unknown;
  output?: unknown;
  error?: string;
}

export interface HarnessRunInput {
  userId: string;
  messages: AiMessage[];
  providerConfigId?: string;
  /** Conversación a la que pertenece la corrida (opcional). */
  conversationId?: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  locale?: 'es' | 'en';
  signal?: AbortSignal;
  approveTool?: (call: AiToolCall) => Promise<boolean>;
}

export interface HarnessRunResult {
  runId: string;
  content: string;
  provider: AiProviderKind;
  model: string;
  usage: AiUsage;
  finishReason: AiFinishReason;
  steps: HarnessToolStep[];
  pendingApprovals?: AiToolCall[];
}

export interface AiChatResult extends HarnessRunResult {
  createdAt: Date;
}
