import { Injectable, Logger } from '@nestjs/common';
import { IpReputationProvider, IpReputationProviderResult } from '../../domain/ip-reputation';

interface AbuseIpdbResponse {
  data?: {
    abuseConfidenceScore?: number;
    isTor?: boolean;
    usageType?: string;
    isp?: string;
    countryCode?: string;
  };
}

const TIMEOUT_MS = Number(process.env.REPUTATION_TIMEOUT_MS ?? 1200);

/**
 * AbuseIPDB: score de abuso y Tor. El plan gratuito permite 1.000 checks/día.
 * Sin `ABUSEIPDB_API_KEY` el proveedor queda inactivo.
 */
@Injectable()
export class AbuseIpdbProvider implements IpReputationProvider {
  readonly name = 'abuseipdb';
  private readonly logger = new Logger('AbuseIpdbProvider');

  async lookup(ip: string): Promise<IpReputationProviderResult> {
    const key = process.env.ABUSEIPDB_API_KEY;
    if (!key) return {};

    try {
      const url = new URL('https://api.abuseipdb.com/api/v2/check');
      url.searchParams.set('ipAddress', ip);
      url.searchParams.set('maxAgeInDays', '90');

      const response = await fetch(url, {
        headers: { Key: key, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const body = (await response.json()) as AbuseIpdbResponse;
      const data = body.data ?? {};
      const abuseScore =
        typeof data.abuseConfidenceScore === 'number'
          ? Math.max(0, Math.min(100, data.abuseConfidenceScore))
          : null;

      return {
        abuseScore,
        isTor: data.isTor === true,
        isDatacenter: /data center|hosting|transit/i.test(
          data.usageType ?? '',
        ),
        country: data.countryCode?.toUpperCase().slice(0, 2) ?? null,
        asOrg: data.isp ?? null,
        sources: ['abuseipdb'],
      };
    } catch (error) {
      this.logger.warn(
        `AbuseIPDB lookup failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return {};
    }
  }
}
