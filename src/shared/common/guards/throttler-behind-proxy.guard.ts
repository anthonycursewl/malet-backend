import { Injectable, ExecutionContext, Logger } from '@nestjs/common';
import { ThrottlerGuard, ThrottlerException } from '@nestjs/throttler';
import type { Request } from 'express';
import { clientIp } from 'src/shared/common/http/client-ip';

/**
 * Rate limiting con la IP resuelta por el proxy de confianza.
 *
 * No se leen cabeceras como `x-forwarded-for` o `cf-connecting-ip` de forma
 * directa: el cliente puede inyectarlas y rotar de identidad en cada request.
 */
@Injectable()
export class ThrottlerBehindProxyGuard extends ThrottlerGuard {
  private readonly logger = new Logger('RateLimiter');

  protected async getTracker(req: Record<string, any>): Promise<string> {
    return clientIp(req as unknown as Request) ?? 'unknown';
  }

  protected async throwThrottlingException(
    context: ExecutionContext,
    throttlerLimitDetail: any,
  ): Promise<void> {
    const request = context.switchToHttp().getRequest();
    const ip = await this.getTracker(request);
    const path = request.path || request.url;

    this.logger.warn(
      `⚠️ Rate limit exceeded: IP=${ip}, Path=${path}, ` +
        `Limit=${throttlerLimitDetail.limit}, TTL=${throttlerLimitDetail.ttl}ms`,
    );

    throw new ThrottlerException('Too Many Requests - Please slow down');
  }
}
