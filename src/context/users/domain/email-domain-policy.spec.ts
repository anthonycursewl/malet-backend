import { ForbiddenException } from '@nestjs/common';
import {
  ALLOWED_EMAIL_DOMAINS,
  INTERNAL_EMAIL_DOMAIN,
  assertAllowedEmailDomain,
  getEmailDomain,
  isAllowedEmailDomain,
} from './email-domain-policy';

describe('email domain policy', () => {
  it('allows well-known consumer providers', () => {
    expect(isAllowedEmailDomain('user@gmail.com')).toBe(true);
    expect(isAllowedEmailDomain('USER@Outlook.com')).toBe(true);
    expect(isAllowedEmailDomain(' user@proton.me ')).toBe(true);
  });

  it('allows breadriuss.com and its subdomains', () => {
    expect(isAllowedEmailDomain('dev@breadriuss.com')).toBe(true);
    expect(isAllowedEmailDomain('dev@team.breadriuss.com')).toBe(true);
    expect(isAllowedEmailDomain('dev@a.b.breadriuss.com')).toBe(true);
  });

  it('rejects disposable and unknown domains', () => {
    expect(isAllowedEmailDomain('x@mailinator.com')).toBe(false);
    expect(isAllowedEmailDomain('x@tempmail.com')).toBe(false);
    expect(isAllowedEmailDomain('x@example.test')).toBe(false);
    expect(isAllowedEmailDomain('x@random-corp.io')).toBe(false);
  });

  it('does not accept lookalike breadriuss domains', () => {
    expect(isAllowedEmailDomain('x@notbreadriuss.com')).toBe(false);
    expect(isAllowedEmailDomain('x@breadriuss.com.evil.com')).toBe(false);
    expect(isAllowedEmailDomain('x@breadriuss.co')).toBe(false);
  });

  it('rejects malformed emails', () => {
    expect(isAllowedEmailDomain('')).toBe(false);
    expect(isAllowedEmailDomain('no-at-sign')).toBe(false);
    expect(isAllowedEmailDomain('user@')).toBe(false);
    expect(getEmailDomain('user@GMAIL.COM.')).toBe('gmail.com');
  });

  it('throws ForbiddenException with a helpful message', () => {
    expect(() => assertAllowedEmailDomain('x@mailinator.com')).toThrow(
      ForbiddenException,
    );
    expect(() => assertAllowedEmailDomain('user@gmail.com')).not.toThrow();
  });

  it('keeps the provider list normalized', () => {
    expect(ALLOWED_EMAIL_DOMAINS.length).toBeGreaterThan(10);
    for (const domain of ALLOWED_EMAIL_DOMAINS) {
      expect(domain).toBe(domain.toLowerCase());
      expect(domain).not.toContain('@');
    }
    expect(INTERNAL_EMAIL_DOMAIN).toBe('breadriuss.com');
  });
});
