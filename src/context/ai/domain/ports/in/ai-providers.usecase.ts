import type {
  AiModelInfo,
  AiProviderCatalogItem,
  AiProviderConfig,
  AiProviderTestResult,
} from 'src/context/ai/domain/types';

export const AI_PROVIDERS_USECASE = Symbol('AI_PROVIDERS_USECASE');

export interface ConnectProviderInput {
  provider: string;
  format?: string;
  label: string;
  apiKey: string;
  model: string;
  baseUrl?: string;
  isDefault?: boolean;
}

export interface UpdateProviderInput {
  label?: string;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  format?: string;
  isDefault?: boolean;
}

export interface AiProvidersList {
  catalog: AiProviderCatalogItem[];
  connections: AiProviderConfig[];
}

export interface AiProvidersUseCase {
  list(userId: string): Promise<AiProvidersList>;
  connect(
    userId: string,
    input: ConnectProviderInput,
  ): Promise<AiProviderConfig>;
  update(
    userId: string,
    id: string,
    input: UpdateProviderInput,
  ): Promise<AiProviderConfig>;
  remove(userId: string, id: string): Promise<void>;
  test(userId: string, id: string): Promise<AiProviderTestResult>;
  models(userId: string, id: string): Promise<AiModelInfo[]>;
  catalog(): AiProviderCatalogItem[];
}
