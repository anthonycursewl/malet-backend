import { createHash, randomBytes } from 'node:crypto';

/** Prefijo público para reconocer un token de Malet sin validarlo. */
export const API_TOKEN_PREFIX = 'mlt_';

/** No actualizamos `last_used_at` en cada petición para no escribir de más. */
export const API_TOKEN_LAST_USED_THROTTLE_MS = 5 * 60_000;

export type GeneratedApiToken = {
  token: string;
  hash: string;
  prefix: string;
};

export function hashApiToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function isApiToken(value: string): boolean {
  return value.startsWith(API_TOKEN_PREFIX);
}

/** 32 bytes aleatorios en base64url: 43 caracteres sin símbolos raros. */
export function generateApiToken(): GeneratedApiToken {
  const token = `${API_TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`;
  return {
    token,
    hash: hashApiToken(token),
    prefix: token.slice(0, 12),
  };
}
