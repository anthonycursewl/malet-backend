import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { clientIp, hashIp } from 'src/shared/common/http/client-ip';
import { BlocklistService } from '../../../application/blocklist.service';
import { IpReputationService } from '../../../application/ip-reputation.service';
import { TurnstileService, TURNSTILE_ACTION } from '../../../application/turnstile.service';
import { riskThresholdsFromEnv, scoreRisk } from '../../../domain/risk-scoring';
import { buildVisitorContext } from '../http/request-context';

/**
 * Guard de riesgo para la ingesta pública. Solo actúa en `RISK_MODE=enforce`;
 * en sombra deja pasar todo. Decide únicamente con caché local: nunca llama a
 * un proveedor externo en el camino del request.
 */
@Injectable()
export class NoteRiskGuard implements CanActivate {
  constructor(
    private readonly blocklist: BlocklistService,
    private readonly reputation: IpReputationService,
    private readonly turnstile: TurnstileService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (process.env.RISK_MODE !== 'enforce') return true;

    const request = context.switchToHttp().getRequest<Request>();
    const ip = clientIp(request);
    const ipHash = hashIp(ip);
    if (!ipHash) return true;

    const contextData = buildVisitorContext(request);
    if (await this.blocklist.isBlocked(ipHash, contextData.asn)) {
      throw new ForbiddenException('Access denied');
    }

    const reputation = await this.reputation.getCached(ipHash);
    if (!reputation) return true;

    const result = scoreRisk(
      {
        isTor: reputation.isTor,
        isProxy: reputation.isProxy,
        isVpn: reputation.isVpn,
        isDatacenter: reputation.isDatacenter,
        isResidentialProxy: reputation.isResidentialProxy,
        isCrawler: reputation.isCrawler,
        abuseScore: reputation.abuseScore,
        fraudScore: reputation.fraudScore,
      },
      riskThresholdsFromEnv(),
    );

    if (result.action === 'block') {
      throw new ForbiddenException('Access denied');
    }

    if (result.action === 'challenge') {
      const token =
        request.header('cf-turnstile-response') ??
        request.header('x-turnstile-token') ??
        '';
      const verification = await this.turnstile.verify(token, ip);
      if (!verification.configured) return true;

      const expectedHostnames = (process.env.TURNSTILE_HOSTNAMES ?? '')
        .split(',')
        .map((hostname) => hostname.trim().toLowerCase())
        .filter(Boolean);

      const passed =
        verification.success &&
        verification.action === TURNSTILE_ACTION &&
        expectedHostnames.length > 0 &&
        verification.hostname !== null &&
        expectedHostnames.includes(verification.hostname);

      if (passed) return true;

      throw new HttpException(
        { error: 'challenge_required' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}
