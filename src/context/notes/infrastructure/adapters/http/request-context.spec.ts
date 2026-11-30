import { buildVisitorContext, clientIp, normalizeIp } from './request-context';

const makeRequest = (headers: Record<string, string>, ip?: string) =>
  ({
    headers,
    ip,
    socket: {},
  }) as any;

describe('request-context', () => {
  it('takes the first valid IP from x-forwarded-for', () => {
    const req = makeRequest({
      'x-forwarded-for': '203.0.113.9, 10.0.0.1',
      'cf-connecting-ip': '198.51.100.4',
    });

    expect(clientIp(req)).toBe('203.0.113.9');
  });

  it('falls back to cf-connecting-ip and then req.ip', () => {
    expect(
      clientIp(
        makeRequest({
          'x-forwarded-for': 'not-an-ip',
          'cf-connecting-ip': '198.51.100.4',
        }),
      ),
    ).toBe('198.51.100.4');

    expect(clientIp(makeRequest({}, '192.0.2.10'))).toBe('192.0.2.10');
  });

  it('normalizes bracketed IPv6 and IPv4 with port', () => {
    expect(normalizeIp('[2001:db8::1]:443')).toBe('2001:db8::1');
    expect(normalizeIp('192.0.2.1:8080')).toBe('192.0.2.1');
    expect(normalizeIp('garbage')).toBeNull();
  });

  it('builds the visitor context from CDN headers only', () => {
    const context = buildVisitorContext(
      makeRequest({
        'x-forwarded-for': '203.0.113.9',
        'user-agent': 'Mozilla/5.0',
        'cf-ipcountry': 've',
        'cf-region': 'Lara',
        'cf-ipcity': 'Barquisimeto',
        'cf-asn': '8048',
      }),
    );

    expect(context).toEqual({
      ip: '203.0.113.9',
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
