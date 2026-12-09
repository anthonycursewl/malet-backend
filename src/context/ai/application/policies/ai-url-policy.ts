import { BadRequestException, Injectable } from '@nestjs/common';
import type { AiProviderKind } from 'src/context/ai/domain/types';
import { AiConfigService } from 'src/context/ai/application/ai-config.service';

/**
 * Valida la URL base de una conexión BYOK y evita SSRF básico.
 * `http://localhost` se permite en desarrollo; las redes privadas requieren
 * `AI_ALLOW_PRIVATE_BASE_URL=true` (Ollama/self-hosted).
 */
@Injectable()
export class AiUrlPolicy {
  constructor(private readonly config: AiConfigService) {}

  resolve(
    _kind: AiProviderKind,
    value: string | undefined,
    defaultBaseUrl: string,
  ): string {
    const raw = value?.trim() || defaultBaseUrl;
    if (!raw) {
      throw new BadRequestException(
        'La URL base es obligatoria para este proveedor.',
      );
    }

    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new BadRequestException('La URL base no es válida.');
    }

    if (!['http:', 'https:'].includes(url.protocol)) {
      throw new BadRequestException('La URL base debe usar http o https.');
    }

    const local = this.isLocal(url);
    if (
      url.protocol === 'http:' &&
      !this.config.allowInsecureBaseUrl &&
      !local
    ) {
      throw new BadRequestException(
        'La URL base debe usar https. Para desarrollo local, habilita AI_ALLOW_INSECURE_BASE_URL.',
      );
    }

    if (!this.config.allowPrivateBaseUrl && this.isPrivateHost(url.hostname)) {
      throw new BadRequestException(
        'La URL base apunta a una red privada. Habilita AI_ALLOW_PRIVATE_BASE_URL para permitirlo.',
      );
    }

    return raw.replace(/\/+$/, '');
  }

  private isLocal(url: URL): boolean {
    return (
      url.hostname === 'localhost' ||
      url.hostname === '127.0.0.1' ||
      url.hostname === '::1'
    );
  }

  private isPrivateHost(hostname: string): boolean {
    const host = hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.local')) return true;
    if (host === '::1' || host === '0.0.0.0') return true;
    if (/^127\./.test(host)) return true;
    if (/^10\./.test(host)) return true;
    if (/^192\.168\./.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return true;
    return false;
  }
}
