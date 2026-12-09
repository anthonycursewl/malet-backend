import { Inject, Injectable } from '@nestjs/common';
import { AiError } from 'src/context/ai/domain/errors';
import type {
  AiModelInfo,
  AiProviderCatalogItem,
  AiProviderConfigWithSecret,
  AiProviderKind,
  AiProviderRuntimeConfig,
  AiProviderTestResult,
} from 'src/context/ai/domain/types';
import {
  AI_PROVIDER_CONFIG_REPOSITORY,
  type AiProviderConfigRepository,
} from 'src/context/ai/domain/ports/out/ai-provider-config.repository';
import {
  LLM_PROVIDER_FACTORY,
  type LlmProvider,
  type LlmProviderFactory,
} from 'src/context/ai/domain/ports/out/llm-provider.port';
import {
  SECRET_CIPHER_PORT,
  type SecretCipherPort,
} from 'src/context/ai/domain/ports/out/secret-cipher.port';
import { AiConfigService } from 'src/context/ai/application/ai-config.service';

export const AI_PROVIDER_CATALOG: AiProviderCatalogItem[] = [
  {
    kind: 'openai',
    label: 'OpenAI',
    description: 'Modelos GPT con tool calling y streaming.',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4.1-mini',
    docsUrl: 'https://platform.openai.com/api-keys',
    supportsTools: true,
  },
  {
    kind: 'gemini',
    label: 'Google Gemini',
    description: 'Gemini a través de su endpoint compatible con OpenAI.',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
    docsUrl: 'https://aistudio.google.com/apikey',
    supportsTools: true,
  },
  {
    kind: 'anthropic',
    label: 'Anthropic',
    description: 'Claude a través de su capa compatible con OpenAI.',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-sonnet-4-5',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    supportsTools: true,
  },
  {
    kind: 'openrouter',
    label: 'OpenRouter',
    description: 'Un solo endpoint para cientos de modelos.',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4.1-mini',
    docsUrl: 'https://openrouter.ai/keys',
    supportsTools: true,
  },
  {
    kind: 'groq',
    label: 'Groq',
    description: 'Inferencia rápida con modelos abiertos.',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    docsUrl: 'https://console.groq.com/keys',
    supportsTools: true,
  },
  {
    kind: 'ollama',
    label: 'Ollama',
    description: 'Modelos locales o self-hosted.',
    defaultBaseUrl: 'http://localhost:11434/v1',
    defaultModel: 'llama3.2',
    docsUrl: 'https://ollama.com',
    supportsTools: true,
    requiresBaseUrl: true,
  },
  {
    kind: 'openai-compatible',
    label: 'OpenAI-compatible',
    description: 'Cualquier gateway compatible con Chat Completions.',
    defaultBaseUrl: '',
    defaultModel: 'gpt-4o-mini',
    docsUrl: '',
    supportsTools: true,
    requiresBaseUrl: true,
  },
];

export interface ResolvedProvider {
  provider: LlmProvider;
  kind: AiProviderKind;
  model: string;
  configId: string | null;
  source: 'user' | 'platform';
}

@Injectable()
export class ProviderRegistryService {
  private readonly factories = new Map<AiProviderKind, LlmProviderFactory>();

  constructor(
    @Inject(AI_PROVIDER_CONFIG_REPOSITORY)
    private readonly configs: AiProviderConfigRepository,
    @Inject(SECRET_CIPHER_PORT)
    private readonly cipher: SecretCipherPort,
    @Inject(LLM_PROVIDER_FACTORY)
    factories: LlmProviderFactory[],
    private readonly config: AiConfigService,
  ) {
    for (const factory of factories) {
      this.factories.set(factory.kind, factory);
    }
  }

  catalog(): AiProviderCatalogItem[] {
    return AI_PROVIDER_CATALOG;
  }

  getCatalogItem(kind: AiProviderKind): AiProviderCatalogItem | undefined {
    return AI_PROVIDER_CATALOG.find((item) => item.kind === kind);
  }

  async resolve(
    userId: string,
    providerConfigId?: string,
  ): Promise<ResolvedProvider> {
    if (providerConfigId) {
      return this.fromConfig(
        await this.getConfigOrThrow(userId, providerConfigId),
      );
    }

    const configs = await this.configs.list(userId);
    const selected = configs.find((config) => config.isDefault) ?? configs[0];
    if (selected) {
      const config = await this.configs.get(userId, selected.id);
      if (config) return this.fromConfig(config);
    }

    return this.platformFallback();
  }

  async modelsForUser(userId: string): Promise<AiModelInfo[]> {
    const resolved = await this.resolve(userId);
    try {
      return await resolved.provider.listModels();
    } catch {
      return [{ id: resolved.model, supportsTools: true }];
    }
  }

  async testConnection(
    userId: string,
    configId: string,
  ): Promise<AiProviderTestResult> {
    const config = await this.getConfigOrThrow(userId, configId);
    return this.fromConfig(config).provider.testConnection();
  }

  async modelsForConfig(
    userId: string,
    configId: string,
  ): Promise<AiModelInfo[]> {
    const config = await this.getConfigOrThrow(userId, configId);
    return this.fromConfig(config).provider.listModels();
  }

  private async getConfigOrThrow(
    userId: string,
    configId: string,
  ): Promise<AiProviderConfigWithSecret> {
    const config = await this.configs.get(userId, configId);
    if (!config) {
      throw new AiError(
        'AI_NOT_CONFIGURED',
        'La conexión de IA seleccionada no existe.',
      );
    }
    return config;
  }

  private fromConfig(config: AiProviderConfigWithSecret): ResolvedProvider {
    const catalog = this.getCatalogItem(config.provider);
    const baseUrl = config.baseUrl || catalog?.defaultBaseUrl || '';
    if (!baseUrl) {
      throw new AiError(
        'AI_NOT_CONFIGURED',
        'La conexión necesita una URL base para este proveedor.',
      );
    }

    const apiKey = this.cipher.decrypt(config.secret);
    const provider = this.createProvider({
      kind: config.provider,
      apiKey,
      baseUrl,
      model: config.model,
      timeoutMs: this.config.requestTimeoutMs,
    });

    return {
      provider,
      kind: config.provider,
      model: config.model,
      configId: config.id,
      source: 'user',
    };
  }

  private platformFallback(): ResolvedProvider {
    const kind = this.config.defaultProvider;
    const model = this.config.defaultModel;
    const catalog = this.getCatalogItem(kind);
    const apiKey = this.config.platformApiKey || this.config.apiKeyFor(kind);

    if (!apiKey) {
      throw new AiError(
        'AI_NOT_CONFIGURED',
        'No hay una conexión de IA configurada. Agrega una API key en Configuración.',
      );
    }

    const baseUrl =
      this.config.platformBaseUrl || catalog?.defaultBaseUrl || '';
    if (!baseUrl) {
      throw new AiError(
        'AI_NOT_CONFIGURED',
        'Falta la URL base del proveedor de IA de la plataforma.',
      );
    }

    return {
      provider: this.createProvider({
        kind,
        apiKey,
        baseUrl,
        model,
        timeoutMs: this.config.requestTimeoutMs,
      }),
      kind,
      model,
      configId: null,
      source: 'platform',
    };
  }

  private createProvider(config: AiProviderRuntimeConfig): LlmProvider {
    const factory =
      this.factories.get(config.kind) ??
      this.factories.get('openai-compatible');
    if (!factory) {
      throw new AiError(
        'AI_NOT_CONFIGURED',
        `El proveedor ${config.kind} no está soportado.`,
      );
    }
    return factory.create(config);
  }
}
