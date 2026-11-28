import { ForbiddenException } from '@nestjs/common';

/**
 * Consumer email providers that are accepted by default. Anything outside
 * this list (and outside the company domain below) is rejected: disposable or
 * unknown domains cannot log in or register.
 */
export const ALLOWED_EMAIL_DOMAINS = [
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'ymail.com',
  'rocketmail.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'proton.me',
  'protonmail.com',
  'tuta.com',
  'tutanota.com',
  'zoho.com',
  'gmx.com',
  'gmx.net',
  'mail.com',
  'aol.com',
  'fastmail.com',
] as const;

/** Company domain: the apex and any subdomain are always accepted. */
export const INTERNAL_EMAIL_DOMAIN = 'breadriuss.com';

export function getEmailDomain(email: string): string | null {
  const normalized = (email ?? '').trim().toLowerCase();
  const at = normalized.lastIndexOf('@');
  if (at === -1) {
    return null;
  }

  const domain = normalized.slice(at + 1).replace(/\.$/, '');
  return domain || null;
}

export function isAllowedEmailDomain(email: string): boolean {
  const domain = getEmailDomain(email);
  if (!domain) {
    return false;
  }

  if (
    domain === INTERNAL_EMAIL_DOMAIN ||
    domain.endsWith(`.${INTERNAL_EMAIL_DOMAIN}`)
  ) {
    return true;
  }

  return (ALLOWED_EMAIL_DOMAINS as readonly string[]).includes(domain);
}

export function assertAllowedEmailDomain(email: string): void {
  if (!isAllowedEmailDomain(email)) {
    throw new ForbiddenException(
      'Este dominio de correo no está permitido. Usa un proveedor de correo conocido o una cuenta @breadriuss.com.',
    );
  }
}
