import type {
  AiModelInfo,
  AiProviderKind,
  AiProviderRuntimeConfig,
  AiProviderTestResult,
  LlmRequest,
  LlmResponse,
} from 'src/context/ai/domain/types';

export const LLM_PROVIDER_FACTORY = Symbol('LLM_PROVIDER_FACTORY');

/** Contrato que implementa cada proveedor (OpenAI-compatible, Gemini, etc.). */
export interface LlmProvider {
  readonly kind: AiProviderKind;
  chat(request: LlmRequest): Promise<LlmResponse>;
  listModels(): Promise<AiModelInfo[]>;
  testConnection(): Promise<AiProviderTestResult>;
}

/** Fábrica que construye un proveedor con credenciales de un usuario. */
export interface LlmProviderFactory {
  readonly kind: AiProviderKind;
  create(config: AiProviderRuntimeConfig): LlmProvider;
}
