import { afterAll, afterEach, expect, it, vi } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import { redis } from '../../src/config/redis.js';

afterEach(() => vi.unstubAllEnvs());
afterAll(async () => {
  await prisma.$disconnect();
  await redis.quit();
});

it('limits booking attempts, but not looking at tickets', async () => {
  vi.stubEnv('NODE_ENV', 'production'); // the limits are off under "test"
  const api = request(app);

  for (let i = 0; i < 15; i++) expect((await api.get('/api/v1/bookings')).status).toBe(401);

  const attempts: number[] = [];
  for (let i = 0; i < 11; i++) attempts.push((await api.post('/api/v1/bookings').send({})).status);
  expect(attempts).toEqual([...Array(10).fill(401), 429]);
});
