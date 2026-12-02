import { Injectable, Logger } from '@nestjs/common';
import { IpReputationProvider, IpReputationProviderResult } from '../../domain/ip-reputation';

interface IpinfoResponse {
  country?: string;
  region?: string;
  city?: string;
  org?: string;
  asn?: { asn?: string; name?: string } | string;
  privacy?: {
    vpn?: boolean;
    proxy?: boolean;
    tor?: boolean;
    relay?: boolean;
    hosting?: boolean;
    service?: string;
  };
}

const TIMEOUT_MS = Number(process.env.REPUTATION_TIMEOUT_MS ?? 1200);

function parseAsn(value: unknown): number | null {
  const raw =
    value && typeof value === 'object' && 'asn' in value
      ? (value as { asn?: unknown }).asn
      : value;

  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const digits = raw.replace(/\D/g, '');
    const parsed = Number(digits);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  return null;
}

/**
 * IPinfo Core: geo, ASN y flags de privacidad cuando el plan los incluye.
 * Si no hay token, el proveedor queda inactivo sin romper la ingesta.
 */
@Injectable()
export class IpinfoProvider implements IpReputationProvider {
  readonly name = 'ipinfo';
  private readonly logger = new Logger('IpinfoProvider');

  async lookup(ip: string): Promise<IpReputationProviderResult> {
    const token = process.env.IPINFO_TOKEN;
    if (!token) return {};

    try {
      const response = await fetch(
        `https://ipinfo.io/${encodeURIComponent(ip)}/json?token=${encodeURIComponent(token)}`,
        {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = (await response.json()) as IpinfoResponse;
      const privacy = data.privacy ?? {};
      const org = data.org ?? null;
      const asnFromOrg = org?.match(/\bAS(\d+)\b/i)?.[1];
      const asn = parseAsn(data.asn) ?? parseAsn(asnFromOrg);

      return {
        asn,
        asOrg:
          (typeof data.asn === 'object' ? data.asn?.name : null) ??
          org?.replace(/^AS\d+\s+/i, '') ??
          null,
        country: data.country?.toUpperCase().slice(0, 2) ?? null,
        region: data.region ?? null,
        city: data.city ?? null,
        isVpn: privacy.vpn === true,
        isProxy: privacy.proxy === true,
        isTor: privacy.tor === true,
        isRelay: privacy.relay === true,
        isDatacenter: privacy.hosting === true,
        sources: ['ipinfo'],
      };
    } catch (error) {
      this.logger.warn(
        `IPinfo lookup failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return {};
    }
  }
}
