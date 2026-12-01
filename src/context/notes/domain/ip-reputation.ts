export type ReputationStatus = 'ok' | 'partial' | 'error' | 'degraded';

export interface IpReputationSnapshot {
  ipHash: string;
  asn: number | null;
  asOrg: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  isProxy: boolean;
  isVpn: boolean;
  isTor: boolean;
  isRelay: boolean;
  isDatacenter: boolean;
  isCrawler: boolean;
  isResidentialProxy: boolean;
  abuseScore: number | null;
  fraudScore: number | null;
  sources: string[];
  status: ReputationStatus;
  expiresAt: Date;
  raw?: unknown;
}

export type IpReputationProviderResult = Partial<
  Omit<IpReputationSnapshot, 'ipHash' | 'expiresAt' | 'status'>
>;

export const IP_REPUTATION_PROVIDERS = Symbol('IP_REPUTATION_PROVIDERS');

/** Puerto de un proveedor externo de reputación (IPinfo, AbuseIPDB…). */
export interface IpReputationProvider {
  readonly name: string;
  lookup(ip: string): Promise<IpReputationProviderResult>;
}
