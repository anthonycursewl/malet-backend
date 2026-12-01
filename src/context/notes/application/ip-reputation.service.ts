import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  IP_REPUTATION_PROVIDERS,
  IpReputationProvider,
  IpReputationSnapshot,
} from '../domain/ip-reputation';
import {
  NOTE_RISK_REPOSITORY_PORT,
  NoteRiskRepository,
} from '../domain/ports/out/note-risk.repository';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Rangos privados/reservados que no se consultan en proveedores. */
function isPrivateIp(ip: string): boolean {
  if (ip === '::1' || ip.startsWith('fc') || ip.startsWith('fd')) return true;
  if (ip.startsWith('127.') || ip.startsWith('10.')) return true;
  if (ip.startsWith('192.168.')) return true;

  const match = ip.match(/^172\.(\d{1,3})\./);
  if (match) {
    const second = Number(match[1]);
    if (second >= 16 && second <= 31) return true;
  }

  if (ip.startsWith('169.254.')) return true;
  if (ip.startsWith('::ffff:')) return isPrivateIp(ip.slice(7));
  return false;
}

function ttlFor(snapshot: IpReputationSnapshot): number {
  if (snapshot.status === 'error') return 15 * MINUTE;
  if (snapshot.isTor || snapshot.isResidentialProxy) return HOUR;
  if ((snapshot.abuseScore ?? 0) >= 60) return 6 * HOUR;
  if (snapshot.isDatacenter || snapshot.isVpn || snapshot.isProxy) return DAY;
  return 7 * DAY;
}

@Injectable()
export class IpReputationService {
  private readonly logger = new Logger('IpReputationService');

  constructor(
    @Inject(NOTE_RISK_REPOSITORY_PORT)
    private readonly repository: NoteRiskRepository,
    @Inject(IP_REPUTATION_PROVIDERS)
    private readonly providers: IpReputationProvider[],
  ) {}

  /**
   * Solo caché: lo usa el guard antes de crear una vista. Nunca llama a un
   * proveedor para no añadir latencia al camino de lectura/ingesta.
   */
  async getCached(ipHash: string): Promise<IpReputationSnapshot | null> {
    const cached = await this.repository.findReputation(ipHash);
    if (!cached) return null;
    return cached.expiresAt.getTime() > Date.now() ? cached : null;
  }

  /**
   * Devuelve la reputación cacheada o consulta los proveedores configurados.
   * Nunca lanza: ante un fallo devuelve `degraded` y el scoring sigue con
   * señales locales.
   */
  async get(ipHash: string, ip: string | null): Promise<IpReputationSnapshot> {
    const cached = await this.getCached(ipHash);
    if (cached) return cached;

    const empty = this.emptySnapshot(ipHash);

    if (
      process.env.REPUTATION_ENABLED === 'false' ||
      !ip ||
      isPrivateIp(ip) ||
      this.providers.length === 0
    ) {
      return empty;
    }

    const results = await Promise.allSettled(
      this.providers.map((provider) => provider.lookup(ip)),
    );

    const snapshot: IpReputationSnapshot = { ...empty };
    let fulfilled = 0;

    for (const result of results) {
      if (result.status !== 'fulfilled') continue;
      fulfilled += 1;
      const value = result.value;

      if (value.asn !== undefined) snapshot.asn = value.asn;
      if (value.asOrg !== undefined) snapshot.asOrg = value.asOrg;
      if (value.country !== undefined) snapshot.country = value.country;
      if (value.region !== undefined) snapshot.region = value.region;
      if (value.city !== undefined) snapshot.city = value.city;
      if (value.isProxy !== undefined) snapshot.isProxy = value.isProxy;
      if (value.isVpn !== undefined) snapshot.isVpn = value.isVpn;
      if (value.isTor !== undefined) snapshot.isTor = value.isTor;
      if (value.isRelay !== undefined) snapshot.isRelay = value.isRelay;
      if (value.isDatacenter !== undefined) {
        snapshot.isDatacenter = value.isDatacenter;
      }
      if (value.isCrawler !== undefined) snapshot.isCrawler = value.isCrawler;
      if (value.isResidentialProxy !== undefined) {
        snapshot.isResidentialProxy = value.isResidentialProxy;
      }
      if (value.abuseScore !== undefined) {
        snapshot.abuseScore = value.abuseScore;
      }
      if (value.fraudScore !== undefined) {
        snapshot.fraudScore = value.fraudScore;
      }
      for (const source of value.sources ?? []) {
        if (!snapshot.sources.includes(source)) snapshot.sources.push(source);
      }
    }

    if (fulfilled === 0) {
      snapshot.status = 'degraded';
    } else if (fulfilled < this.providers.length) {
      snapshot.status = 'partial';
    } else {
      snapshot.status = 'ok';
    }

    snapshot.expiresAt = new Date(Date.now() + ttlFor(snapshot));

    try {
      await this.repository.saveReputation(snapshot);
    } catch (error) {
      this.logger.warn(
        `Could not cache reputation: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    return snapshot;
  }

  private emptySnapshot(ipHash: string): IpReputationSnapshot {
    return {
      ipHash,
      asn: null,
      asOrg: null,
      country: null,
      region: null,
      city: null,
      isProxy: false,
      isVpn: false,
      isTor: false,
      isRelay: false,
      isDatacenter: false,
      isCrawler: false,
      isResidentialProxy: false,
      abuseScore: null,
      fraudScore: null,
      sources: [],
      status: 'degraded',
      expiresAt: new Date(),
    };
  }
}
