import { Inject, Injectable } from '@nestjs/common';
import { AiError } from 'src/context/ai/domain/errors';
import type {
  AiApiFormat,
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
    description: 'Modelos GPT de OpenAI.',
    formats: ['openai'],
    defaultFormat: 'openai',
    baseUrls: { openai: 'https://api.openai.com/v1' },
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4.1-mini',
    docsUrl: 'https://platform.openai.com/api-keys',
    supportsTools: true,
  },
  {
    kind: 'gemini',
    label: 'Google Gemini',
    description: 'Gemini a través de su endpoint compatible con OpenAI.',
    formats: ['openai'],
    defaultFormat: 'openai',
    baseUrls: {
      openai: 'https://generativelanguage.googleapis.com/v1beta/openai',
    },
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
    docsUrl: 'https://aistudio.google.com/apikey',
    supportsTools: true,
  },
  {
    kind: 'anthropic',
    label: 'Anthropic',
    description: 'Claude con la API nativa de Messages.',
    formats: ['anthropic', 'openai'],
    defaultFormat: 'anthropic',
    baseUrls: {
      anthropic: 'https://api.anthropic.com/v1',
      openai: 'https://api.anthropic.com/v1',
    },
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-sonnet-4-5',
    defaultModels: {
      anthropic: 'claude-sonnet-4-5',
      openai: 'claude-sonnet-4-5',
    },
    docsUrl: 'https://console.anthropic.com/settings/keys',
    supportsTools: true,
  },
  {
    kind: 'openrouter',
    label: 'OpenRouter',
    description: 'Cientos de modelos con un solo endpoint.',
    formats: ['openai', 'anthropic'],
    defaultFormat: 'openai',
    baseUrls: {
      openai: 'https://openrouter.ai/api/v1',
      anthropic: 'https://openrouter.ai/api/v1',
    },
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4.1-mini',
    defaultModels: {
      openai: 'openai/gpt-4.1-mini',
      anthropic: 'anthropic/claude-sonnet-4.5',
    },
    docsUrl: 'https://openrouter.ai/keys',
    supportsTools: true,
  },
  {
    kind: 'opencode',
    label: 'OpenCode API',
    description:
      'OpenCode Models: se factura contra el saldo del workspace, no contra la suscripción Go.',
    formats: ['openai', 'anthropic'],
    defaultFormat: 'openai',
    baseUrls: {
      openai: 'https://opencode.ai/inference/openai/v1',
      anthropic: 'https://opencode.ai/inference/anthropic/v1',
    },
    defaultBaseUrl: 'https://opencode.ai/inference/openai/v1',
    defaultModel: 'gpt-6-luna',
    defaultModels: {
      openai: 'gpt-6-luna',
      anthropic: 'claude-sonnet-4-6',
    },
    docsUrl: 'https://opencode.ai/console',
    supportsTools: true,
  },
  {
    kind: 'opencode-go',
    label: 'OpenCode Go',
    description:
      'Suscripción OpenCode Go/Plus/Teams: usa la allowance mensual incluida.',
    formats: ['openai', 'anthropic'],
    defaultFormat: 'openai',
    baseUrls: {
      openai: 'https://opencode.ai/inference/go/openai/v1',
      anthropic: 'https://opencode.ai/inference/go/anthropic/v1',
    },
    defaultBaseUrl: 'https://opencode.ai/inference/go/openai/v1',
    defaultModel: 'glm-5.3-flash',
    defaultModels: {
      openai: 'glm-5.3-flash',
      anthropic: 'claude-haiku-5-5',
    },
    docsUrl: 'https://opencode.ai/console/go',
    supportsTools: true,
  },
  {
    kind: 'groq',
    label: 'Groq',
    description: 'Inferencia rápida con modelos abiertos.',
    formats: ['openai'],
    defaultFormat: 'openai',
    baseUrls: { openai: 'https://api.groq.com/openai/v1' },
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    docsUrl: 'https://console.groq.com/keys',
    supportsTools: true,
  },
  {
    kind: 'ollama',
    label: 'Ollama',
    description: 'Modelos locales o self-hosted.',
    formats: ['openai'],
    defaultFormat: 'openai',
    baseUrls: { openai: 'http://localhost:11434/v1' },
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
    formats: ['openai', 'anthropic'],
    defaultFormat: 'openai',
    baseUrls: {},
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
  format: AiApiFormat;
  model: string;
  configId: string | null;
  source: 'user' | 'platform';
}

@Injectable()
export class ProviderRegistryService {
  private readonly factories = new Map<AiApiFormat, LlmProviderFactory>();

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
      this.factories.set(factory.format, factory);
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
    const baseUrl =
      config.baseUrl ||
      catalog?.baseUrls[config.format] ||
      catalog?.defaultBaseUrl ||
      '';
    if (!baseUrl) {
      throw new AiError(
        'AI_NOT_CONFIGURED',
        'La conexión necesita una URL base para este proveedor.',
      );
    }

    const apiKey = this.cipher.decrypt(config.secret);
    const provider = this.createProvider({
      kind: config.provider,
      format: config.format,
      apiKey,
      baseUrl,
      model: config.model,
      timeoutMs: this.config.requestTimeoutMs,
    });

    return {
      provider,
      kind: config.provider,
      format: config.format,
      model: config.model,
      configId: config.id,
      source: 'user',
    };
  }

  private platformFallback(): ResolvedProvider {
    const kind = this.config.defaultProvider;
    const catalog = this.getCatalogItem(kind);
    const format = catalog?.defaultFormat ?? 'openai';
    const model = catalog?.defaultModels?.[format] ?? this.config.defaultModel;
    const apiKey = this.config.platformApiKey || this.config.apiKeyFor(kind);

    if (!apiKey) {
      throw new AiError(
        'AI_NOT_CONFIGURED',
        'No hay una conexión de IA configurada. Agrega una API key en Configuración.',
      );
    }

    const baseUrl =
      this.config.platformBaseUrl ||
      catalog?.baseUrls[format] ||
      catalog?.defaultBaseUrl ||
      '';
    if (!baseUrl) {
      throw new AiError(
        'AI_NOT_CONFIGURED',
        'Falta la URL base del proveedor de IA de la plataforma.',
      );
    }

    return {
      provider: this.createProvider({
        kind,
        format,
        apiKey,
        baseUrl,
        model,
        timeoutMs: this.config.requestTimeoutMs,
      }),
      kind,
      format,
      model,
      configId: null,
      source: 'platform',
    };
  }

  private createProvider(config: AiProviderRuntimeConfig): LlmProvider {
    const factory =
      this.factories.get(config.format) ?? this.factories.get('openai');
    if (!factory) {
      throw new AiError(
        'AI_NOT_CONFIGURED',
        `El formato ${config.format} no está soportado.`,
      );
    }
    return factory.create(config);
  }
}
