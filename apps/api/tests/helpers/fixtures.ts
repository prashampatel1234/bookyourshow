import crypto from 'node:crypto';
import { prisma } from '../../src/config/database.js';
import { redis } from '../../src/config/redis.js';
import { mongoose } from '../../src/config/mongodb.js';
import { generateAccessToken } from '../../src/services/auth.service.js';

export const LAYOUT = [
  { tier: 'Classic', rows: [0, 1, 2], price: 150 },
  { tier: 'Prime', rows: [3, 4, 5], price: 225 },
  { tier: 'Prime Plus', rows: [6, 7], price: 300 },
  // row 8 ("I") is an aisle gap: no seats
  { tier: 'Recliner', rows: [9], price: 450 },
];

/**
 * Refuses to run destructive test steps against anything but a *_test database.
 * (A hard-coded Mongo dbName once sent a test's deleteMany to the dev data.)
 */
export async function assertTestDatabases(): Promise<void> {
  const [{ db }] = await prisma.$queryRawUnsafe<{ db: string }[]>('SELECT current_database() AS db');
  const problems: string[] = [];
  if (!db.endsWith('_test')) problems.push(`Postgres database "${db}"`);
  if (mongoose.connection.readyState === 1 && !mongoose.connection.name.endsWith('_test')) {
    problems.push(`Mongo database "${mongoose.connection.name}"`);
  }
  if (problems.length) throw new Error(`Refusing to modify non-test data: ${problems.join(', ')}`);
}

export async function resetStores(): Promise<void> {
  await assertTestDatabases();
  if (redis.status === 'wait') await redis.connect();
  await redis.flushdb(); // logical DB 15 only (see test-env.ts)
  await prisma.$executeRawUnsafe(
    'TRUNCATE outbox_events, booked_seats, payments, bookings, showtimes, screens, theaters, users RESTART IDENTITY CASCADE',
  );
}

export async function createUser(name = 'Test User') {
  const user = await prisma.user.create({
    data: {
      name,
      email: `${crypto.randomUUID()}@test.local`,
      passwordHash: 'not-a-real-hash',
      emailVerified: true,
    },
  });
  const token = generateAccessToken({ userId: user.id, email: user.email, role: user.role });
  return { user, auth: { Authorization: `Bearer ${token}` } };
}

export async function createShowtime(opts: { daysAhead?: number; preBooked?: string[]; multiplier?: number } = {}) {
  const theater = await prisma.theater.create({ data: { name: 'Test Cinema', city: 'Ahmedabad' } });
  const screen = await prisma.screen.create({
    data: { theaterId: theater.id, name: 'Screen 1', rows: 10, cols: 16, seatLayout: LAYOUT },
  });

  const day = new Date();
  day.setUTCDate(day.getUTCDate() + (opts.daysAhead ?? 1));
  const showDate = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()));

  return prisma.showtime.create({
    data: {
      movieTmdbId: 1,
      movieTitle: 'Test Movie',
      screenId: screen.id,
      showDate,
      showTime: '09:00 PM',
      priceMultiplier: opts.multiplier ?? 1.5,
      bookedSeats: opts.preBooked ?? [],
    },
  });
}

export function checkoutSignature(orderId: string, paymentId: string): string {
  return crypto.createHmac('sha256', 'test_key_secret').update(`${orderId}|${paymentId}`).digest('hex');
}

export function webhookSignature(body: string): string {
  return crypto.createHmac('sha256', 'test_webhook_secret').update(body).digest('hex');
}
