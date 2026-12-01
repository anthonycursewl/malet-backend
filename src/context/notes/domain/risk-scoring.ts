export type RiskAction =
  | 'allow'
  | 'monitor'
  | 'throttle'
  | 'challenge'
  | 'block';

export interface RiskSignals {
  isTor?: boolean;
  isProxy?: boolean;
  isVpn?: boolean;
  isDatacenter?: boolean;
  isResidentialProxy?: boolean;
  isCrawler?: boolean;
  abuseScore?: number | null;
  fraudScore?: number | null;
  honeypot?: boolean;
  noJs?: boolean;
  uaMismatch?: boolean;
  acceptLanguageMissing?: boolean;
  viewsPerMinute?: number;
  distinctNotesPerHour?: number;
  duplicateBurst?: boolean;
}

export interface RiskThresholds {
  monitor: number;
  throttle: number;
  challenge: number;
  block: number;
}

export const DEFAULT_RISK_THRESHOLDS: RiskThresholds = {
  monitor: 30,
  throttle: 50,
  challenge: 70,
  block: 85,
};

export interface RiskScore {
  score: number;
  reasons: string[];
  action: RiskAction;
}

/**
 * Score determinista y explicable (0-100). Las señales de infraestructura
 * anónima pesan más que las de comportamiento para no castigar a un VPN
 * limpio con comportamiento humano.
 */
export function scoreRisk(
  signals: RiskSignals,
  thresholds: RiskThresholds = DEFAULT_RISK_THRESHOLDS,
): RiskScore {
  let score = 0;
  const reasons: string[] = [];

  const add = (points: number, reason: string) => {
    if (points <= 0) return;
    score += points;
    reasons.push(reason);
  };

  if (signals.honeypot) add(100, 'honeypot');
  if (signals.isTor) add(35, 'tor');
  if (signals.isResidentialProxy) add(30, 'residential_proxy');
  else if (signals.isProxy) add(18, 'proxy');
  if (signals.isVpn) add(8, 'vpn');
  if (signals.isDatacenter) add(15, 'datacenter');
  if (signals.isCrawler) add(20, 'crawler');
  if (signals.abuseScore) add(Math.round(signals.abuseScore * 0.2), 'abuseipdb');
  if (signals.fraudScore) add(Math.round(signals.fraudScore * 0.2), 'fraud_score');
  if (signals.noJs) add(18, 'no_js');
  if (signals.uaMismatch) add(12, 'ua_mismatch');
  if (signals.acceptLanguageMissing) add(6, 'no_accept_language');
  if ((signals.viewsPerMinute ?? 0) > 6) add(15, 'velocity_ip');
  if ((signals.distinctNotesPerHour ?? 0) > 25) add(15, 'crawl_pattern');
  if (signals.duplicateBurst) add(10, 'duplicate_events');

  const final = Math.min(100, Math.round(score));
  const action: RiskAction =
    final >= thresholds.block
      ? 'block'
      : final >= thresholds.challenge
        ? 'challenge'
        : final >= thresholds.throttle
          ? 'throttle'
          : final >= thresholds.monitor
            ? 'monitor'
            : 'allow';

  return { score: final, reasons, action };
}

/** Umbrales configurables por entorno, con fallback seguro. */
export function riskThresholdsFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): RiskThresholds {
  const read = (key: string, fallback: number) => {
    const value = Number(env[key]);
    return Number.isFinite(value) && value >= 0 && value <= 100
      ? value
      : fallback;
  };

  return {
    monitor: read('RISK_THRESHOLD_MONITOR', DEFAULT_RISK_THRESHOLDS.monitor),
    throttle: read('RISK_THRESHOLD_THROTTLE', DEFAULT_RISK_THRESHOLDS.throttle),
    challenge: read(
      'RISK_THRESHOLD_CHALLENGE',
      DEFAULT_RISK_THRESHOLDS.challenge,
    ),
    block: read('RISK_THRESHOLD_BLOCK', DEFAULT_RISK_THRESHOLDS.block),
  };
}
