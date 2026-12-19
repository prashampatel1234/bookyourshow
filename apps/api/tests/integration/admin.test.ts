import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import { redis } from '../../src/config/redis.js';
import { generateAccessToken } from '../../src/services/auth.service.js';
import { createShowtime, createUser, resetStores } from '../helpers/fixtures.js';

const api = request(app);

beforeAll(async () => {
  await mongoose.connect(process.env.MONGODB_URI!);
});
beforeEach(resetStores);
afterEach(() => vi.useRealTimers());
afterAll(async () => {
  await mongoose.disconnect();
  await prisma.$disconnect();
  await redis.quit();
});

async function createAdmin() {
  const { user } = await createUser('Admin');
  await prisma.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });
  return { user, auth: () => ({ Authorization: `Bearer ${generateAccessToken({ userId: user.id, email: user.email, role: 'ADMIN' })}` }) };
}

async function bookingAt(userId: string, showtimeId: string, id: string, bookedAt: Date) {
  await prisma.booking.create({
    data: { id, userId, showtimeId, movieTmdbId: 1, movieTitle: 'Test Movie', seats: [{ id: 'A1', tier: 'Classic', price: 292.5 }], totalAmount: 292.5, status: 'CONFIRMED', bookedAt },
  });
}

describe('admin', () => {
  it('is closed to customers', async () => {
    const { auth } = await createUser();
    expect((await api.get('/api/v1/admin/stats').set(auth)).status).toBe(403);
    expect((await api.get('/api/v1/admin/stats')).status).toBe(401);
  });

  it('explains that a theater or showtime in use cannot be deleted', async () => {
    const admin = await createAdmin();
    const show = await createShowtime();
    const screen = await prisma.screen.findUniqueOrThrow({ where: { id: show.screenId } });
    await bookingAt(admin.user.id, show.id, 'BYS-AAAAAA', new Date());

    for (const path of [`theaters/${screen.theaterId}`, `showtimes/${show.id}`]) {
      const res = await api.delete(`/api/v1/admin/${path}`).set(admin.auth());
      expect(res.status).toBe(409);
      expect(res.body.error).toMatchObject({ code: 'IN_USE', message: expect.stringContaining('still in use') });
    }
    expect(await prisma.showtime.count()).toBe(1);
  });

  it('answers 404 for something already deleted', async () => {
    const admin = await createAdmin();
    const res = await api.delete('/api/v1/admin/showtimes/00000000-0000-4000-8000-000000000000').set(admin.auth());
    expect(res.status).toBe(404);
  });

  it('uses the Indian calendar day for "today"', async () => {
    const admin = await createAdmin();
    // 01:30 in India on 11 Jan is still 10 Jan in UTC
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2030-01-10T20:00:00Z') });
    const yesterday = await createShowtime({ daysAhead: 0 }); // 10 Jan
    const today = await createShowtime({ daysAhead: 1 }); // 11 Jan
    await bookingAt(admin.user.id, yesterday.id, 'BYS-AAAAAA', new Date('2030-01-10T18:00:00Z')); // 23:30 IST, 10 Jan
    await bookingAt(admin.user.id, today.id, 'BYS-BBBBBB', new Date('2030-01-10T19:00:00Z')); // 00:30 IST, 11 Jan

    const shows = await api.get('/api/v1/admin/showtimes').set(admin.auth());
    expect(shows.body.data.showtimes.map((s: { id: string }) => s.id)).toEqual([today.id]);

    const { stats } = (await api.get('/api/v1/admin/stats').set(admin.auth())).body.data;
    expect(stats).toMatchObject({ totalBookings: 2, bookingsToday: 1, revenueThisWeek: 585 });
  });
});
