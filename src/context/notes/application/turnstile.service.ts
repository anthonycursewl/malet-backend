import { Injectable, Logger } from '@nestjs/common';

const TIMEOUT_MS = 2000;

/**
 * Verificación server-side de Cloudflare Turnstile. Si no hay secreto
 * configurado, el challenge es fail-open para no bloquear lectores en un
 * despliegue que aún no lo haya activado.
 */
@Injectable()
export class TurnstileService {
  private readonly logger = new Logger('TurnstileService');

  async verify(token: string, ip?: string | null): Promise<boolean> {
    const secret = process.env.TURNSTILE_SECRET_KEY;
    if (!secret) {
      this.logger.warn(
        'TURNSTILE_SECRET_KEY is not set; challenge verification is skipped',
      );
      return true;
    }

    const response = (token ?? '').trim();
    if (!response) return false;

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
      if (!result.ok) return false;

      const data = (await result.json()) as { success?: boolean };
      return data.success === true;
    } catch (error) {
      this.logger.warn(
        `Turnstile verification failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
  }
}
