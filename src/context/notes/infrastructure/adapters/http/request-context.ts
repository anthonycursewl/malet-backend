import type { Request } from 'express';
import { VisitorContext } from '../../../domain/ports/in/note-analytics.usecase';
import {
  clientIp,
  normalizeIp,
} from 'src/shared/common/http/client-ip';

export { clientIp, normalizeIp };

const MAX_TEXT = 255;

const headerValue = (req: Request, name: string): string | null => {
  const raw = req.headers?.[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  const trimmed = (value ?? '').trim();
  return trimmed || null;
};

const truncate = (value: string | null, max: number): string | null =>
  value ? value.slice(0, max) : null;

/**
 * Contexto de red para la ingesta: solo headers de proxy/CDN, sin llamadas
 * externas. Si falta geo/ISP se guarda `null` y la vista no se bloquea.
 */
export function buildVisitorContext(req: Request): VisitorContext {
  const rawCountry =
    headerValue(req, 'cf-ipcountry') ?? headerValue(req, 'x-vercel-ip-country');
  const country = rawCountry?.toUpperCase().match(/^[A-Z]{2}$/)
    ? rawCountry.toUpperCase()
    : null;

  return {
    ip: clientIp(req),
    user_agent: truncate(headerValue(req, 'user-agent'), 512),
    country,
    region: truncate(
      headerValue(req, 'cf-region') ??
        headerValue(req, 'x-vercel-ip-country-region'),
      MAX_TEXT,
    ),
    city: truncate(
      headerValue(req, 'cf-ipcity') ?? headerValue(req, 'x-vercel-ip-city'),
      MAX_TEXT,
    ),
    isp: truncate(headerValue(req, 'cf-isp'), MAX_TEXT),
    asn: truncate(
      headerValue(req, 'cf-asn') ?? headerValue(req, 'x-vercel-ip-asn'),
      64,
    ),
  };
}
