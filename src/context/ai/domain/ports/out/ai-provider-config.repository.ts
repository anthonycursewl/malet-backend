import type {
  AiApiFormat,
  AiProviderConfig,
  AiProviderConfigWithSecret,
  AiProviderKind,
  EncryptedSecret,
} from 'src/context/ai/domain/types';

export const AI_PROVIDER_CONFIG_REPOSITORY = Symbol(
  'AI_PROVIDER_CONFIG_REPOSITORY',
);

export interface CreateAiProviderConfigInput {
  userId: string;
  provider: AiProviderKind;
  format: AiApiFormat;
  label: string;
  model: string;
  baseUrl: string | null;
  isDefault: boolean;
  secret: EncryptedSecret;
}

export interface UpdateAiProviderConfigInput {
  label?: string;
  model?: string;
  baseUrl?: string | null;
  format?: AiApiFormat;
  isDefault?: boolean;
  secret?: EncryptedSecret;
}

export interface AiProviderConfigRepository {
  list(userId: string): Promise<AiProviderConfig[]>;
  get(userId: string, id: string): Promise<AiProviderConfigWithSecret | null>;
  create(
    input: CreateAiProviderConfigInput,
  ): Promise<AiProviderConfigWithSecret>;
  update(
    userId: string,
    id: string,
    input: UpdateAiProviderConfigInput,
  ): Promise<AiProviderConfigWithSecret>;
  remove(userId: string, id: string): Promise<void>;
  setDefault(userId: string, id: string): Promise<void>;
}
