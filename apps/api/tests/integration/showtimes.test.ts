import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import { redis } from '../../src/config/redis.js';
import { createShowtime, resetStores } from '../helpers/fixtures.js';

const api = request(app);
const list = async (query: object) => (await api.get('/api/v1/showtimes').query(query)).body.data;

beforeEach(resetStores);
afterEach(() => vi.useRealTimers());
afterAll(async () => {
  await prisma.$disconnect();
  await redis.quit();
});

/** Copies a show onto many new screens, at the given time. */
async function copies(count: number, showTime: string, from: Awaited<ReturnType<typeof createShowtime>>) {
  const { id: _id, bookedSeats: _seats, ...show } = await prisma.showtime.findUniqueOrThrow({ where: { id: from.id } });
  const { id: _screen, seatLayout, ...screen } = await prisma.screen.findUniqueOrThrow({ where: { id: from.screenId } });
  for (let i = 0; i < count; i++) {
    const { id: screenId } = await prisma.screen.create({ data: { ...screen, seatLayout: seatLayout!, name: `Copy ${showTime} ${i}` } });
    await prisma.showtime.create({ data: { ...show, screenId, showTime } });
  }
}

describe('listing showtimes', () => {
  it('reports every page, and each show appears exactly once', async () => {
    const first = await createShowtime();
    await copies(24, '07:15 PM', first);
    const date = first.showDate.toISOString().slice(0, 10);

    const one = await list({ date, limit: 10, page: 1 });
    expect(one.pagination).toMatchObject({ total: 25, totalPages: 3 });
    const rest = [await list({ date, limit: 10, page: 2 }), await list({ date, limit: 10, page: 3 })];
    const ids = [one, ...rest].flatMap((p) => p.showtimes.map((s: { id: string }) => s.id));
    expect(new Set(ids).size).toBe(25);
  });

  it("leaves out today's shows that have started, from the list and the count", async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2030-05-10T12:00:00Z') }); // 5:30 pm in India
    const show = await createShowtime({ daysAhead: 0 });
    await copies(3, '09:30 AM', show);
    await copies(2, '10:00 PM', show);
    await prisma.showtime.delete({ where: { id: show.id } });

    const page = await list({ date: '2030-05-10', limit: 2 });
    expect(page.showtimes.map((s: { showTime: string }) => s.showTime)).toEqual(['10:00 PM', '10:00 PM']);
    expect(page.pagination).toMatchObject({ total: 2, totalPages: 1 });
  });
});
