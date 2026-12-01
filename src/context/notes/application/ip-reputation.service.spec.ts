import { IpReputationService } from './ip-reputation.service';
import type { IpReputationProvider } from '../domain/ip-reputation';
import type { NoteRiskRepository } from '../domain/ports/out/note-risk.repository';

const makeRepository = () =>
  ({
    findReputation: jest.fn().mockResolvedValue(null),
    saveReputation: jest.fn().mockResolvedValue(undefined),
  }) as unknown as jest.Mocked<NoteRiskRepository>;

describe('IpReputationService', () => {
  it('returns a cached snapshot without calling providers', async () => {
    const repository = makeRepository();
    const cached = {
      ipHash: 'hash',
      asn: null,
      asOrg: null,
      country: 'VE',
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
      sources: ['ipinfo'],
      status: 'ok' as const,
      expiresAt: new Date(Date.now() + 60_000),
    };
    repository.findReputation.mockResolvedValue(cached);
    const provider = { name: 'ipinfo', lookup: jest.fn() };
    const service = new IpReputationService(repository, [provider]);

    const result = await service.get('hash', '203.0.113.5');

    expect(result).toBe(cached);
    expect(provider.lookup).not.toHaveBeenCalled();
  });

  it('does not query providers for private ranges', async () => {
    const repository = makeRepository();
    const provider = { name: 'ipinfo', lookup: jest.fn() };
    const service = new IpReputationService(repository, [provider]);

    const result = await service.get('hash', '192.168.1.20');

    expect(result.status).toBe('degraded');
    expect(provider.lookup).not.toHaveBeenCalled();
    expect(repository.saveReputation).not.toHaveBeenCalled();
  });

  it('merges provider results and caches the snapshot', async () => {
    const repository = makeRepository();
    const providers: IpReputationProvider[] = [
      {
        name: 'ipinfo',
        lookup: jest.fn().mockResolvedValue({
          country: 'VE',
          isVpn: true,
          sources: ['ipinfo'],
        }),
      },
      {
        name: 'abuseipdb',
        lookup: jest.fn().mockResolvedValue({
          abuseScore: 80,
          isTor: true,
          sources: ['abuseipdb'],
        }),
      },
    ];
    const service = new IpReputationService(repository, providers);

    const result = await service.get('hash', '203.0.113.5');

    expect(result.status).toBe('ok');
    expect(result.country).toBe('VE');
    expect(result.isVpn).toBe(true);
    expect(result.isTor).toBe(true);
    expect(result.abuseScore).toBe(80);
    expect(result.sources).toEqual(['ipinfo', 'abuseipdb']);
    expect(repository.saveReputation).toHaveBeenCalledWith(result);
  });

  it('degrades when all providers fail', async () => {
    const repository = makeRepository();
    const provider = {
      name: 'ipinfo',
      lookup: jest.fn().mockRejectedValue(new Error('timeout')),
    };
    const service = new IpReputationService(repository, [provider]);

    const result = await service.get('hash', '203.0.113.5');

    expect(result.status).toBe('degraded');
    expect(result.sources).toEqual([]);
  });
});
