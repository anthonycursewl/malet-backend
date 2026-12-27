import type {
  AiApiFormat,
  AiModelInfo,
  AiProviderKind,
  AiProviderRuntimeConfig,
  AiProviderTestResult,
  LlmRequest,
  LlmResponse,
} from 'src/context/ai/domain/types';

export const LLM_PROVIDER_FACTORY = Symbol('LLM_PROVIDER_FACTORY');

/** Contrato que implementa cada proveedor (OpenAI-compatible, Anthropic, etc.). */
export interface LlmProvider {
  readonly kind: AiProviderKind;
  readonly format: AiApiFormat;
  chat(request: LlmRequest): Promise<LlmResponse>;
  listModels(): Promise<AiModelInfo[]>;
  testConnection(): Promise<AiProviderTestResult>;
}

/** Fábrica que construye un proveedor con credenciales de un usuario. */
export interface LlmProviderFactory {
  readonly format: AiApiFormat;
  create(config: AiProviderRuntimeConfig): LlmProvider;
}
