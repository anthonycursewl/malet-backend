import { isIP } from 'net';
import type { Request } from 'express';
import { VisitorContext } from '../../../domain/ports/in/note-analytics.usecase';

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
 * Normaliza una IP de proxy: quita corchetes IPv6 y el puerto de IPv4,
 * descarta valores que no sean una IP real. `null` si no hay ninguna válida.
 */
export function normalizeIp(value?: string | null): string | null {
  let candidate = (value ?? '').split(',')[0].trim();
  if (!candidate) return null;

  if (candidate.startsWith('[')) {
    const end = candidate.indexOf(']');
    if (end > 0) candidate = candidate.slice(1, end);
  } else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(candidate)) {
    candidate = candidate.slice(0, candidate.lastIndexOf(':'));
  }

  return isIP(candidate) ? candidate : null;
}

/** IP del cliente: `x-forwarded-for`, `cf-connecting-ip` o `req.ip`. */
export function clientIp(req: Request): string | null {
  const forwarded = headerValue(req, 'x-forwarded-for');
  const candidates = [
    forwarded?.split(',')[0],
    headerValue(req, 'cf-connecting-ip'),
    req.ip,
    req.socket?.remoteAddress,
  ];

  for (const candidate of candidates) {
    const ip = normalizeIp(candidate);
    if (ip) return ip;
  }
  return null;
}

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
