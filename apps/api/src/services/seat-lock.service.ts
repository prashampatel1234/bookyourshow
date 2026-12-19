import { redis } from '../config/redis.js';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { logger } from '../middleware/logger.js';

// ═══════════════════════════════════════════════════════════════════════════
// Seat holds (Redis) + sold seats (PostgreSQL)
//
//   Hold:  bys:seat:{<showtimeId>}:<seatId>  →  <bookingId>   (TTL)
//   Sold:  booked_seats table, PK (showtime_id, seat_id)
//
// Holds are a short-lived, best-effort reservation so two shoppers don't pick
// the same seat. One key per seat + a Lua script makes "check every seat, then
// claim them all" a single atomic step, so concurrent requests can't both win.
// The {showtimeId} hash tag keeps a showtime's keys in one Redis Cluster slot.
//
// Redis is NOT the source of truth for sold seats: if keys are evicted or the
// instance restarts, the booked_seats primary key still rejects a double sale.
// ═══════════════════════════════════════════════════════════════════════════

const KEY_PREFIX = 'bys:seat:';

function seatKey(showtimeId: string, seatId: string): string {
  return `${KEY_PREFIX}{${showtimeId}}:${seatId}`;
}

function seatIdFromKey(key: string): string {
  return key.slice(key.lastIndexOf(':') + 1);
}

// KEYS = seat keys, ARGV[1] = owner (bookingId), ARGV[2] = ttl seconds.
// Returns the 1-based indexes of seats held by someone else (empty = success).
// Re-entrant: the owner can call it again to refresh its own TTL.
const LOCK_LUA = `
local owner = ARGV[1]
local ttl = tonumber(ARGV[2])
local conflicts = {}
for i, key in ipairs(KEYS) do
  local current = redis.call('GET', key)
  if current and current ~= owner then
    table.insert(conflicts, i)
  end
end
if #conflicts > 0 then
  return conflicts
end
for _, key in ipairs(KEYS) do
  redis.call('SET', key, owner, 'EX', ttl)
end
return {}
`;

// Deletes only the keys this owner holds (never someone else's fresh hold).
const RELEASE_LUA = `
local owner = ARGV[1]
local released = 0
for _, key in ipairs(KEYS) do
  if redis.call('GET', key) == owner then
    redis.call('DEL', key)
    released = released + 1
  end
end
return released
`;

// ═══════════════════════════════════════════════════════════════════════════
// Seats sold in PostgreSQL (real bookings + the generator's simulated sales)
// ═══════════════════════════════════════════════════════════════════════════
export async function getSoldSeats(showtimeId: string, seatIds?: string[]): Promise<Set<string>> {
  const [claims, showtime] = await Promise.all([
    prisma.bookedSeat.findMany({
      where: { showtimeId, ...(seatIds ? { seatId: { in: seatIds } } : {}) },
      select: { seatId: true },
    }),
    prisma.showtime.findUnique({ where: { id: showtimeId }, select: { bookedSeats: true } }),
  ]);

  const sold = new Set(claims.map((c) => c.seatId));
  const simulated = Array.isArray(showtime?.bookedSeats) ? (showtime!.bookedSeats as string[]) : [];
  for (const s of simulated) {
    if (!seatIds || seatIds.includes(s)) sold.add(s);
  }
  return sold;
}

// ═══════════════════════════════════════════════════════════════════════════
// Seats currently held in Redis for a showtime, optionally with their owners
// ═══════════════════════════════════════════════════════════════════════════
export async function getHeldSeats(showtimeId: string): Promise<Map<string, string>> {
  const pattern = `${KEY_PREFIX}{${showtimeId}}:*`;
  const keys: string[] = [];
  let cursor = '0';
  do {
    const [next, batch] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 200);
    cursor = next;
    keys.push(...batch);
  } while (cursor !== '0');

  const held = new Map<string, string>();
  if (keys.length === 0) return held;

  const owners = await redis.mget(...keys);
  keys.forEach((key, i) => {
    const owner = owners[i];
    if (owner) held.set(seatIdFromKey(key), owner);
  });
  return held;
}

// Kept for the showtime seat-map endpoint
export async function getUnavailableSeats(showtimeId: string): Promise<{ booked: string[]; held: string[] }> {
  const [sold, held] = await Promise.all([getSoldSeats(showtimeId), getHeldSeats(showtimeId)]);
  return {
    booked: [...sold],
    held: [...held.keys()].filter((s) => !sold.has(s)),
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Hold seats for a booking. Atomic across all requested seats.
// ═══════════════════════════════════════════════════════════════════════════
export async function lockSeats(
  showtimeId: string,
  seatIds: string[],
  ownerId: string,
  ttlSeconds: number = env.SEAT_HOLD_TTL_SECONDS,
): Promise<{ success: boolean; conflictSeats?: string[] }> {
  if (seatIds.length === 0) return { success: true };

  const keys = seatIds.map((s) => seatKey(showtimeId, s));
  const conflicts = (await redis.eval(LOCK_LUA, keys.length, ...keys, ownerId, ttlSeconds)) as number[];

  if (conflicts.length > 0) {
    return { success: false, conflictSeats: conflicts.map((i) => seatIds[i - 1]!) };
  }

  logger.info(`Seats held: ${seatIds.join(', ')} on ${showtimeId} for ${ownerId} (${ttlSeconds}s)`);
  return { success: true };
}

// ═══════════════════════════════════════════════════════════════════════════
// Release a booking's holds (no-op for seats it no longer owns)
// ═══════════════════════════════════════════════════════════════════════════
export async function releaseSeatLock(showtimeId: string, seatIds: string[], ownerId: string): Promise<number> {
  if (seatIds.length === 0) return 0;
  const keys = seatIds.map((s) => seatKey(showtimeId, s));
  const released = (await redis.eval(RELEASE_LUA, keys.length, ...keys, ownerId)) as number;
  if (released > 0) {
    logger.info(`Seat holds released: ${released} on ${showtimeId} for ${ownerId}`);
  }
  return released;
}
