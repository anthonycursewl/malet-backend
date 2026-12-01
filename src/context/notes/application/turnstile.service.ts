import { Injectable, Logger } from '@nestjs/common';

const TIMEOUT_MS = 5000;
export const TURNSTILE_ACTION = 'note_view';

export interface TurnstileVerification {
  /** `false` si no hay secreto configurado; el guard debe dejar pasar. */
  configured: boolean;
  success: boolean;
  action: string | null;
  hostname: string | null;
}

/**
 * Verificación server-side de Cloudflare Turnstile.
 *
 * Si no hay secreto configurado, el challenge es fail-open para no bloquear
 * lectores en un despliegue que aún no lo haya activado. Cuando sí hay
 * secreto, se exige `success`, la acción esperada y un hostname permitido.
 */
@Injectable()
export class TurnstileService {
  private readonly logger = new Logger('TurnstileService');

  async verify(token: string, ip?: string | null): Promise<TurnstileVerification> {
    const secret = process.env.TURNSTILE_SECRET_KEY;
    if (!secret) {
      this.logger.warn(
        'TURNSTILE_SECRET_KEY is not set; challenge verification is skipped',
      );
      return {
        configured: false,
        success: true,
        action: null,
        hostname: null,
      };
    }

    const response = (token ?? '').trim();
    if (!response || response.length > 2048) {
      return {
        configured: true,
        success: false,
        action: null,
        hostname: null,
      };
    }

    try {
      const body = new URLSearchParams({
        secret,
        response,
      });
      if (ip) body.set('remoteip', ip);

      const result = await fetch(
        'https://challenges.cloudflare.com/turnstile/v0/siteverify',
        {
          method: 'POST',
          body,
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      if (!result.ok) {
        return {
          configured: true,
          success: false,
          action: null,
          hostname: null,
        };
      }

      const data = (await result.json()) as {
        success?: boolean;
        action?: string;
        hostname?: string;
      };

      return {
        configured: true,
        success: data.success === true,
        action: typeof data.action === 'string' ? data.action : null,
        hostname:
          typeof data.hostname === 'string' ? data.hostname.toLowerCase() : null,
      };
    } catch (error) {
      this.logger.warn(
        `Turnstile verification failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return {
        configured: true,
        success: false,
        action: null,
        hostname: null,
      };
    }
  }
}
