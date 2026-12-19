import { describe, expect, it } from 'vitest';
import { buildSeatPriceMap, hasShowStarted, priceSeats, showStartsAt } from '../../src/services/booking.pricing.js';
import { LAYOUT } from '../helpers/fixtures.js';

describe('seat pricing', () => {
  it('maps every seat in the layout to its tier and skips aisle rows', () => {
    const map = buildSeatPriceMap(LAYOUT, 16);
    expect(map.get('A1')).toEqual({ tier: 'Classic', price: 150 });
    // Recliner rows are capped at 10 seats, matching the seat map users see
    expect(map.get('J10')).toEqual({ tier: 'Recliner', price: 450 });
    expect(map.has('J11')).toBe(false);
    expect(map.has('J16')).toBe(false);
    expect(map.has('I1')).toBe(false); // row 8 is an aisle
    expect(map.has('A17')).toBe(false);
    expect(map.size).toBe(8 * 16 + 10); // 8 full rows + one 10-seat recliner row
  });

  it('prices seats from the layout and applies the showtime multiplier', () => {
    const { seats, total, invalid } = priceSeats(['A1', 'D5', 'J2'], LAYOUT, 16, 1.25);
    expect(invalid).toEqual([]);
    expect(seats).toEqual([
      { id: 'A1', tier: 'Classic', price: 187.5 },
      { id: 'D5', tier: 'Prime', price: 281.25 },
      { id: 'J2', tier: 'Recliner', price: 562.5 },
    ]);
    expect(total).toBe(1031.25);
  });

  it('reports seats that do not exist', () => {
    expect(priceSeats(['A1', 'I3', 'J11', 'Z9'], LAYOUT, 16, 1).invalid).toEqual(['I3', 'J11', 'Z9']);
  });

  it('rounds money to paise', () => {
    expect(priceSeats(['A1'], [{ tier: 'Classic', rows: [0], price: 99.99 }], 1, 1.15).total).toBe(114.99);
  });
});

describe('show timing (IST)', () => {
  const date = new Date(Date.UTC(2026, 11, 20));

  it('converts IST wall-clock time to an absolute instant', () => {
    expect(showStartsAt(date, '09:00 PM').toISOString()).toBe('2026-12-20T15:30:00.000Z');
    expect(showStartsAt(date, '12:15 AM').toISOString()).toBe('2026-12-19T18:45:00.000Z');
    expect(showStartsAt(date, '12:30 PM').toISOString()).toBe('2026-12-20T07:00:00.000Z');
  });

  it('knows whether a show has started', () => {
    expect(hasShowStarted(date, '09:00 PM', new Date('2026-12-20T15:29:59Z'))).toBe(false);
    expect(hasShowStarted(date, '09:00 PM', new Date('2026-12-20T15:30:00Z'))).toBe(true);
  });

  it('rejects malformed times', () => {
    expect(() => showStartsAt(date, '21:00')).toThrow(/Unrecognised/);
  });
});
