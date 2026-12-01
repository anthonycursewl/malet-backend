import { createHmac } from 'crypto';
import { isIP } from 'net';
import type { Request } from 'express';

const headerValue = (req: Request, name: string): string | null => {
  const raw = req.headers?.[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  const trimmed = (value ?? '').trim();
  return trimmed || null;
};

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

/**
 * IP del cliente **sin confiar en cabeceras inyectables**.
 *
 * `req.ip` lo resuelve Express según `trust proxy` y la cadena que reconstruye
 * el proxy de confianza. Solo se acepta `cf-connecting-ip` si el despliegue
 * activa `TRUST_CDN_HEADERS=true` y el origen está cerrado al CDN.
 *
 * Nunca se lee `x-forwarded-for` directamente: su primer valor lo controla el
 * cliente y permite saltarse rate limits, deduplicación y bloqueos.
 */
export function clientIp(req: Request): string | null {
  const candidates: Array<string | null | undefined> = [];

  if (process.env.TRUST_CDN_HEADERS === 'true') {
    candidates.push(headerValue(req, 'cf-connecting-ip'));
  }

  candidates.push(req.ip, req.socket?.remoteAddress);

  for (const candidate of candidates) {
    const ip = normalizeIp(candidate);
    if (ip) return ip;
  }

  return null;
}

/**
 * Hash pseudónimo de la IP para deduplicación y reputación.
 * El pepper es un secreto de despliegue; nunca se guarda la IP cruda para
 * estos fines. En desarrollo hay un fallback para no bloquear tests.
 */
export function hashIp(ip: string | null | undefined): string | null {
  if (!ip) return null;

  const pepper = process.env.IP_HASH_PEPPER || 'malet-development-pepper';
  return createHmac('sha256', pepper).update(ip).digest('hex').slice(0, 32);
}

/** Prefijo de red: `/24` para IPv4 y `/64` para IPv6. */
export function ipPrefix(ip: string): string {
  if (ip.includes(':')) {
    return `${ip.split(':').slice(0, 4).join(':')}::/64`;
  }

  const parts = ip.split('.');
  parts[3] = '0';
  return `${parts.join('.')}/24`;
}

/** IP enmascarada para mostrar al dueño de la nota (nunca la IP completa). */
export function maskIp(ip: string | null | undefined): string | null {
  if (!ip) return null;

  if (ip.includes(':')) {
    return `${ip.split(':').slice(0, 4).join(':')}::/64`;
  }

  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  return `${parts[0]}.${parts[1]}.${parts[2]}.0`;
}

/** URL sin query ni hash, para no guardar tokens de terceros en referrers. */
export function trimUrl(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return null;

  try {
    const url = new URL(trimmed);
    return `${url.origin}${url.pathname}`.slice(0, 2048);
  } catch {
    return trimmed.slice(0, 2048);
  }
}
