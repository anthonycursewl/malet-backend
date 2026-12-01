import { scoreRisk } from './risk-scoring';

describe('scoreRisk', () => {
  it('allows a clean human view', () => {
    const result = scoreRisk({ noJs: false, acceptLanguageMissing: false });
    expect(result.score).toBe(0);
    expect(result.action).toBe('allow');
    expect(result.reasons).toEqual([]);
  });

  it('scores Tor and residential proxy heavily', () => {
    const result = scoreRisk({ isTor: true });
    expect(result.score).toBe(35);
    expect(result.action).toBe('monitor');
    expect(result.reasons).toContain('tor');

    const residential = scoreRisk({ isResidentialProxy: true });
    expect(residential.score).toBe(30);
    expect(residential.reasons).toContain('residential_proxy');
  });

  it('combines reputation, behaviour and velocity', () => {
    const result = scoreRisk({
      isTor: true,
      abuseScore: 100,
      noJs: true,
      uaMismatch: true,
      viewsPerMinute: 10,
      distinctNotesPerHour: 30,
    });

    expect(result.score).toBe(100);
    expect(result.action).toBe('block');
    expect(result.reasons).toEqual(
      expect.arrayContaining([
        'tor',
        'abuseipdb',
        'no_js',
        'ua_mismatch',
        'velocity_ip',
        'crawl_pattern',
      ]),
    );
  });

  it('uses configured thresholds', () => {
    const result = scoreRisk(
      { isDatacenter: true },
      { monitor: 10, throttle: 20, challenge: 30, block: 40 },
    );

    expect(result.score).toBe(15);
    expect(result.action).toBe('monitor');
  });

  it('never exceeds 100', () => {
    const result = scoreRisk({
      honeypot: true,
      isTor: true,
      isResidentialProxy: true,
      abuseScore: 100,
      noJs: true,
    });

    expect(result.score).toBe(100);
    expect(result.action).toBe('block');
  });
});
