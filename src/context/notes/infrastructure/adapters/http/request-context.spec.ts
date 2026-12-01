import { buildVisitorContext, clientIp, normalizeIp } from './request-context';

const makeRequest = (headers: Record<string, string>, ip?: string) =>
  ({
    headers,
    ip,
    socket: {},
  }) as any;

describe('request-context', () => {
  const previousCdnFlag = process.env.TRUST_CDN_HEADERS;

  afterEach(() => {
    if (previousCdnFlag === undefined) {
      delete process.env.TRUST_CDN_HEADERS;
    } else {
      process.env.TRUST_CDN_HEADERS = previousCdnFlag;
    }
  });

  it('ignores client-supplied x-forwarded-for and uses req.ip', () => {
    const req = makeRequest(
      {
        'x-forwarded-for': '203.0.113.9, 10.0.0.1',
        'cf-connecting-ip': '198.51.100.4',
      },
      '192.0.2.10',
    );

    expect(clientIp(req)).toBe('192.0.2.10');
  });

  it('only accepts cf-connecting-ip when the CDN trust flag is on', () => {
    const req = makeRequest(
      { 'cf-connecting-ip': '198.51.100.4' },
      '192.0.2.10',
    );

    expect(clientIp(req)).toBe('192.0.2.10');

    process.env.TRUST_CDN_HEADERS = 'true';
    expect(clientIp(req)).toBe('198.51.100.4');
  });

  it('falls back to the socket address when req.ip is missing', () => {
    const req = {
      headers: {},
      socket: { remoteAddress: '192.0.2.44' },
    } as any;

    expect(clientIp(req)).toBe('192.0.2.44');
  });

  it('normalizes bracketed IPv6 and IPv4 with port', () => {
    expect(normalizeIp('[2001:db8::1]:443')).toBe('2001:db8::1');
    expect(normalizeIp('192.0.2.1:8080')).toBe('192.0.2.1');
    expect(normalizeIp('garbage')).toBeNull();
  });

  it('builds the visitor context from trusted network data', () => {
    const context = buildVisitorContext(
      makeRequest(
        {
          'x-forwarded-for': '203.0.113.9',
          'user-agent': 'Mozilla/5.0',
          'cf-ipcountry': 've',
          'cf-region': 'Lara',
          'cf-ipcity': 'Barquisimeto',
          'cf-asn': '8048',
        },
        '192.0.2.10',
      ),
    );

    expect(context).toEqual({
      ip: '192.0.2.10',
      user_agent: 'Mozilla/5.0',
      country: 'VE',
      region: 'Lara',
      city: 'Barquisimeto',
      isp: null,
      asn: '8048',
    });
  });

  it('uses Vercel headers and rejects invalid countries', () => {
    const context = buildVisitorContext(
      makeRequest({
        'x-vercel-ip-country': 'es',
        'x-vercel-ip-country-region': 'Madrid',
        'x-vercel-ip-city': 'Madrid',
      }),
    );

    expect(context.country).toBe('ES');
    expect(context.region).toBe('Madrid');
    expect(context.city).toBe('Madrid');

    const invalid = buildVisitorContext(makeRequest({ 'cf-ipcountry': 'ESP' }));
    expect(invalid.country).toBeNull();
  });

  it('leaves missing geo/ISP as null', () => {
    const context = buildVisitorContext(makeRequest({}));

    expect(context).toEqual({
      ip: null,
      user_agent: null,
      country: null,
      region: null,
      city: null,
      isp: null,
      asn: null,
    });
  });
});
