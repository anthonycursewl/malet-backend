import { BadRequestException } from '@nestjs/common';
import {
  addBillingCycle,
  addDays,
  addMonthsClamped,
  computeNextChargeDate,
  daysBetween,
  daysInMonth,
  formatDateOnly,
  parseDateOnly,
  startOfUtcDay,
} from './billing-date';

const utc = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month - 1, day));

const iso = (value: Date) => value.toISOString().slice(0, 10);

describe('billing-date', () => {
  describe('parseDateOnly', () => {
    it('parses a valid date at UTC midnight', () => {
      expect(parseDateOnly('2026-02-15').toISOString()).toBe(
        '2026-02-15T00:00:00.000Z',
      );
    });

    it('rejects malformed dates and impossible calendar days', () => {
      expect(() => parseDateOnly('15-02-2026')).toThrow(BadRequestException);
      expect(() => parseDateOnly('2026-2-5')).toThrow(BadRequestException);
      expect(() => parseDateOnly('2026-02-30')).toThrow(BadRequestException);
      expect(() => parseDateOnly('2026-13-01')).toThrow(BadRequestException);
      expect(() => parseDateOnly('')).toThrow(BadRequestException);
    });

    it('accepts leap days only on leap years', () => {
      expect(() => parseDateOnly('2024-02-29')).not.toThrow();
      expect(() => parseDateOnly('2026-02-29')).toThrow(BadRequestException);
    });
  });

  describe('formatDateOnly / startOfUtcDay', () => {
    it('formats the UTC calendar day without time', () => {
      expect(formatDateOnly(new Date('2026-07-04T23:59:59.000Z'))).toBe(
        '2026-07-04',
      );
    });

    it('normalizes an instant to UTC midnight', () => {
      expect(
        startOfUtcDay(new Date('2026-07-04T18:30:00.000Z')).toISOString(),
      ).toBe('2026-07-04T00:00:00.000Z');
    });
  });

  describe('addDays / daysBetween', () => {
    it('crosses month and year boundaries', () => {
      expect(iso(addDays(utc(2026, 12, 29), 7))).toBe('2027-01-05');
      expect(daysBetween(utc(2026, 12, 29), utc(2027, 1, 5))).toBe(7);
    });

    it('handles daylight-saving-free UTC differences', () => {
      expect(daysBetween(utc(2026, 3, 1), utc(2026, 3, 1))).toBe(0);
      expect(daysBetween(utc(2026, 3, 10), utc(2026, 3, 1))).toBe(-9);
    });
  });

  describe('daysInMonth', () => {
    it('knows leap years', () => {
      expect(daysInMonth(2024, 1)).toBe(29);
      expect(daysInMonth(2025, 1)).toBe(28);
      expect(daysInMonth(2026, 11)).toBe(31);
      expect(daysInMonth(2026, 3)).toBe(30);
    });
  });

  describe('addMonthsClamped', () => {
    it('clamps January 31 to the end of February', () => {
      expect(iso(addMonthsClamped(utc(2026, 1, 31), 1))).toBe('2026-02-28');
      expect(iso(addMonthsClamped(utc(2024, 1, 31), 1))).toBe('2024-02-29');
    });

    it('clamps to the last day of shorter months', () => {
      expect(iso(addMonthsClamped(utc(2026, 3, 31), 1))).toBe('2026-04-30');
      expect(iso(addMonthsClamped(utc(2026, 5, 31), 3))).toBe('2026-08-31');
    });

    it('honors a preferred billing day when it fits', () => {
      expect(iso(addMonthsClamped(utc(2026, 1, 31), 1, 15))).toBe('2026-02-15');
      expect(iso(addMonthsClamped(utc(2026, 1, 15), 1, 31))).toBe('2026-02-28');
    });
  });

  describe('addBillingCycle', () => {
    it('adds 7 days for weekly plans', () => {
      expect(iso(addBillingCycle(utc(2026, 2, 26), 'weekly'))).toBe(
        '2026-03-05',
      );
    });

    it('advances monthly plans using the billing day', () => {
      expect(iso(addBillingCycle(utc(2026, 1, 31), 'monthly', 31))).toBe(
        '2026-02-28',
      );
      expect(iso(addBillingCycle(utc(2024, 1, 31), 'monthly', 31))).toBe(
        '2024-02-29',
      );
      expect(iso(addBillingCycle(utc(2026, 1, 15), 'monthly', 15))).toBe(
        '2026-02-15',
      );
    });

    it('advances quarterly and yearly plans with end-of-month clamping', () => {
      expect(iso(addBillingCycle(utc(2026, 11, 30), 'quarterly'))).toBe(
        '2027-02-28',
      );
      expect(iso(addBillingCycle(utc(2024, 2, 29), 'yearly'))).toBe(
        '2025-02-28',
      );
      expect(iso(addBillingCycle(utc(2028, 2, 29), 'yearly'))).toBe(
        '2029-02-28',
      );
    });
  });

  describe('computeNextChargeDate', () => {
    it('uses the next monthly billing day on/after activation', () => {
      expect(iso(computeNextChargeDate(utc(2026, 1, 5), 'monthly', 15))).toBe(
        '2026-01-15',
      );
      expect(iso(computeNextChargeDate(utc(2026, 1, 20), 'monthly', 15))).toBe(
        '2026-02-15',
      );
      expect(iso(computeNextChargeDate(utc(2026, 1, 31), 'monthly', 30))).toBe(
        '2026-02-28',
      );
    });

    it('uses activation + one cycle for the remaining cycles', () => {
      expect(iso(computeNextChargeDate(utc(2026, 1, 15), 'weekly'))).toBe(
        '2026-01-22',
      );
      expect(iso(computeNextChargeDate(utc(2026, 1, 15), 'monthly'))).toBe(
        '2026-02-15',
      );
      expect(iso(computeNextChargeDate(utc(2026, 1, 15), 'quarterly'))).toBe(
        '2026-04-15',
      );
      expect(iso(computeNextChargeDate(utc(2024, 2, 29), 'yearly'))).toBe(
        '2025-02-28',
      );
    });
  });
});
