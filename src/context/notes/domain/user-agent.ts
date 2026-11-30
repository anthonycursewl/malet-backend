import { UAParser } from 'ua-parser-js';

export type DeviceType = 'mobile' | 'tablet' | 'desktop' | 'bot';

export interface ParsedUserAgent {
  device_type: DeviceType;
  browser: string | null;
  browser_version: string | null;
  os: string | null;
}

const MAX_BROWSER_LENGTH = 64;
const MAX_VERSION_LENGTH = 32;
const MAX_OS_LENGTH = 64;

/** Heurística para clientes sin navegador real (crawlers, previews, uptime). */
const BOT_PATTERN =
  /bot|crawler|spider|crawling|slurp|bingpreview|facebookexternalhit|headlesschrome|phantomjs|lighthouse|pingdom|uptime|monitor|curl|wget|python-requests/i;

const truncate = (value: string | undefined, max: number): string | null => {
  const trimmed = (value ?? '').trim();
  return trimmed ? trimmed.slice(0, max) : null;
};

/**
 * Clasifica el `User-Agent` con `ua-parser-js`. El `device_type` **nunca** se
 * toma del cliente; solo se aceptan `mobile`, `tablet`, `desktop` o `bot`.
 */
export function parseUserAgent(userAgent?: string | null): ParsedUserAgent {
  const ua = (userAgent ?? '').trim();
  if (!ua) {
    return {
      device_type: 'bot',
      browser: null,
      browser_version: null,
      os: null,
    };
  }

  const parser = new UAParser(ua);
  const browser = parser.getBrowser();
  const device = parser.getDevice();
  const os = parser.getOS();

  let deviceType: DeviceType;
  if (BOT_PATTERN.test(ua)) {
    deviceType = 'bot';
  } else if (device.type === 'mobile') {
    deviceType = 'mobile';
  } else if (device.type === 'tablet') {
    deviceType = 'tablet';
  } else {
    // console/smarttv/wearable/embedded/xr y equipos de escritorio.
    deviceType = 'desktop';
  }

  return {
    device_type: deviceType,
    browser: truncate(browser.name, MAX_BROWSER_LENGTH),
    browser_version: truncate(browser.version, MAX_VERSION_LENGTH),
    os: truncate(os.name, MAX_OS_LENGTH),
  };
}
