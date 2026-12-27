import { createHash } from 'crypto';
import type {
  AiApiFormat,
  AiCacheDirective,
  AiCacheTtl,
  AiProviderKind,
} from 'src/context/ai/domain/types';

export interface AiCacheIdentity {
  userId: string;
  provider: AiProviderKind;
  format: AiApiFormat;
  providerConfigId: string | null;
  model: string;
  conversationId?: string | null;
}

/**
 * Deriva una clave de caché estable para el usuario, su conexión y el modelo.
 * Cuando existe conversación se usa para mantener una sesión pegajosa entre
 * turnos; sin conversación la clave sigue siendo estable por conexión/modelo.
 *
 * No expone datos sensibles: el resultado es un hash truncado y la API key
 * nunca forma parte del material hasheado.
 */
export function aiCacheKey(identity: AiCacheIdentity): string {
  const material = [
    identity.userId,
    identity.provider,
    identity.format,
    identity.providerConfigId ?? 'platform',
    identity.model,
    identity.conversationId ?? 'no-conversation',
  ].join('|');

  return `malet-${createHash('sha256').update(material).digest('hex').slice(0, 40)}`;
}

export function aiCacheDirective(input: {
  enabled: boolean;
  ttl: AiCacheTtl;
  identity: AiCacheIdentity;
}): AiCacheDirective {
  const key = aiCacheKey(input.identity);
  return {
    enabled: input.enabled,
    ttl: input.ttl,
    key,
    sessionId: key,
  };
}
