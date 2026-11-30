import { parseUserAgent } from './user-agent';

describe('parseUserAgent', () => {
  it('detects iOS mobile Safari', () => {
    const result = parseUserAgent(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    );

    expect(result.device_type).toBe('mobile');
    expect(result.browser).toBe('Mobile Safari');
    expect(result.os).toBe('iOS');
  });

  it('detects tablets', () => {
    const result = parseUserAgent(
      'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    );

    expect(result.device_type).toBe('tablet');
  });

  it('detects desktop browsers', () => {
    const result = parseUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    );

    expect(result.device_type).toBe('desktop');
    expect(result.browser).toBe('Chrome');
    expect(result.browser_version).toBe('131.0.0.0');
    expect(result.os).toBe('Windows');
  });

  it('classifies crawlers as bots', () => {
    const result = parseUserAgent(
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    );

    expect(result.device_type).toBe('bot');
  });

  it('treats a missing user agent as a bot', () => {
    expect(parseUserAgent(undefined).device_type).toBe('bot');
    expect(parseUserAgent('').device_type).toBe('bot');
  });
});
