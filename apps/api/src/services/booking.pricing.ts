// ═══════════════════════════════════════════════════════════════════════════
// Pure booking helpers: seat pricing and show timing.
// The server is the only authority on price; anything the client sends
// about tier or price is ignored.
// ═══════════════════════════════════════════════════════════════════════════

export interface SeatLayoutTier {
  tier: string;
  rows: number[];
  price: number;
}

export interface PricedSeat {
  id: string;
  tier: string;
  price: number;
}

const IST_OFFSET_MINUTES = 5 * 60 + 30;

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

// Seat id → tier + base price, e.g. "A1" → { tier: "Classic", price: 150 }
/** Recliners are wider, so their rows hold fewer seats. */
export const RECLINER_MAX_SEATS = 10;

/** Seats in one row of a tier. Single source of truth for the seat map AND pricing. */
export function seatsInRow(tier: string, cols: number): number {
  return tier === 'Recliner' ? Math.min(cols, RECLINER_MAX_SEATS) : cols;
}

export function buildSeatPriceMap(layout: SeatLayoutTier[], cols: number): Map<string, { tier: string; price: number }> {
  const map = new Map<string, { tier: string; price: number }>();
  for (const tier of layout) {
    for (const rowIndex of tier.rows) {
      const rowLabel = String.fromCharCode(65 + rowIndex);
      for (let col = 1; col <= seatsInRow(tier.tier, cols); col++) {
        map.set(`${rowLabel}${col}`, { tier: tier.tier, price: tier.price });
      }
    }
  }
  return map;
}

export function priceSeats(
  seatIds: string[],
  layout: SeatLayoutTier[],
  cols: number,
  multiplier: number,
): { seats: PricedSeat[]; total: number; invalid: string[] } {
  const map = buildSeatPriceMap(layout, cols);
  const seats: PricedSeat[] = [];
  const invalid: string[] = [];

  for (const id of seatIds) {
    const entry = map.get(id);
    if (!entry) {
      invalid.push(id);
      continue;
    }
    seats.push({ id, tier: entry.tier, price: roundMoney(entry.price * multiplier) });
  }

  const total = roundMoney(seats.reduce((sum, s) => sum + s.price, 0));
  return { seats, total, invalid };
}

// showDate is stored as a DATE (UTC midnight), showTime as "10:30 AM" in IST.
export function showStartsAt(showDate: Date, showTime: string): Date {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(showTime.trim());
  if (!match) throw new Error(`Unrecognised show time: "${showTime}"`);

  let hours = Number(match[1]) % 12;
  if (match[3]!.toUpperCase() === 'PM') hours += 12;
  const minutes = Number(match[2]);

  const utcMidnight = Date.UTC(showDate.getUTCFullYear(), showDate.getUTCMonth(), showDate.getUTCDate());
  return new Date(utcMidnight + (hours * 60 + minutes - IST_OFFSET_MINUTES) * 60_000);
}

export function hasShowStarted(showDate: Date, showTime: string, now: Date = new Date()): boolean {
  return showStartsAt(showDate, showTime).getTime() <= now.getTime();
}
