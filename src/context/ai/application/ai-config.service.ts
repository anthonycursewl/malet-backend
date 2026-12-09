import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  isAiProviderKind,
  type AiCacheTtl,
  type AiProviderKind,
} from 'src/context/ai/domain/types';

/**
 * Única puerta de entrada a la configuración del harness. Evita leer
 * `process.env` disperso y centraliza defaults y límites.
 */
@Injectable()
export class AiConfigService {
  constructor(private readonly config: ConfigService) {}

  get defaultProvider(): AiProviderKind {
    const value = this.text('AI_DEFAULT_PROVIDER') ?? 'gemini';
    return isAiProviderKind(value) ? value : 'gemini';
  }

  get defaultModel(): string {
    return this.text('AI_DEFAULT_MODEL') ?? 'gemini-2.5-flash';
  }

  get platformApiKey(): string | undefined {
    return this.text('AI_PLATFORM_API_KEY');
  }

  get platformBaseUrl(): string | undefined {
    return this.text('AI_PLATFORM_BASE_URL');
  }

  get maxToolSteps(): number {
    return this.number('AI_MAX_TOOL_STEPS', 5, 1, 12);
  }

  get maxContextChars(): number {
    return this.number('AI_MAX_CONTEXT_CHARS', 8_000, 1_000, 32_000);
  }

  get maxHistoryMessages(): number {
    return this.number('AI_MAX_HISTORY_MESSAGES', 20, 1, 50);
  }

  get requestTimeoutMs(): number {
    return this.number('AI_REQUEST_TIMEOUT_MS', 60_000, 5_000, 180_000);
  }

  get allowInsecureBaseUrl(): boolean {
    return this.bool('AI_ALLOW_INSECURE_BASE_URL');
  }

  get allowPrivateBaseUrl(): boolean {
    return this.bool('AI_ALLOW_PRIVATE_BASE_URL');
  }

  /** Frecuencia con la que `GET /ai/runs/:id/events` busca eventos nuevos. */
  get runEventPollMs(): number {
    return this.number('AI_RUN_EVENT_POLL_MS', 1_000, 100, 10_000);
  }

  /** Activa los prefijos estables y los breakpoints de caché de prompt. */
  get cacheEnabled(): boolean {
    return this.bool('AI_CACHE_ENABLED', true);
  }

  /** TTL de los breakpoints efímeros de Anthropic (`5m` por defecto). */
  get cacheTtl(): AiCacheTtl {
    return this.text('AI_CACHE_TTL')?.toLowerCase() === '1h' ? '1h' : '5m';
  }

  apiKeyFor(kind: AiProviderKind): string | undefined {
    switch (kind) {
      case 'gemini':
        return this.text('GEMINI_API_KEY');
      case 'openai':
        return this.text('OPENAI_API_KEY');
      case 'anthropic':
        return this.text('ANTHROPIC_API_KEY');
      case 'openrouter':
        return this.text('OPENROUTER_API_KEY');
      case 'groq':
        return this.text('GROQ_API_KEY');
      default:
        return this.text('OPENAI_API_KEY');
    }
  }

  private text(key: string): string | undefined {
    const value = this.config.get<string>(key);
    return value?.trim() || undefined;
  }

  private bool(key: string, fallback = false): boolean {
    const value = this.text(key);
    if (value === undefined) return fallback;
    return value === 'true' || value === '1';
  }

  private number(
    key: string,
    fallback: number,
    min: number,
    max: number,
  ): number {
    const value = Number(this.text(key));
    if (!Number.isFinite(value)) return fallback;
    return Math.min(Math.max(value, min), max);
  }
}
