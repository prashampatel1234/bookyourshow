import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/config/database.js';
import { redis } from '../../src/config/redis.js';
import { bootstrapDatabase } from '../../src/bootstrap/bootstrap.js';
import { THEATERS } from '../../src/bootstrap/theaters.data.js';
import { verifyPassword } from '../../src/services/auth.service.js';
import { createShowtime, resetStores } from '../helpers/fixtures.js';

beforeEach(async () => {
  await resetStores();
  delete process.env.ADMIN_EMAIL;
  delete process.env.ADMIN_PASSWORD;
});

afterEach(() => {
  delete process.env.ADMIN_EMAIL;
  delete process.env.ADMIN_PASSWORD;
});

afterAll(async () => {
  await prisma.$disconnect();
  await redis.quit();
});

describe('production bootstrap', () => {
  it('creates the theatres on an empty database and is a no-op afterwards', async () => {
    await bootstrapDatabase();
    expect(await prisma.theater.count()).toBe(THEATERS.length);
    const screens = THEATERS.reduce((n, t) => n + t.screens.length, 0);
    expect(await prisma.screen.count()).toBe(screens);

    await bootstrapDatabase();
    expect(await prisma.theater.count()).toBe(THEATERS.length);
  });

  it('never touches a database that already has theatres or bookings data', async () => {
    const st = await createShowtime(); // fixture theatre + screen + show
    await bootstrapDatabase();
    expect(await prisma.theater.count()).toBe(1);
    expect(await prisma.showtime.findUnique({ where: { id: st.id } })).not.toBeNull();
  });

  it('creates the admin only from env, and never resets an existing password', async () => {
    await bootstrapDatabase();
    expect(await prisma.user.count()).toBe(0); // no default admin

    process.env.ADMIN_EMAIL = 'Owner@Example.test';
    process.env.ADMIN_PASSWORD = 'first-strong-password';
    await bootstrapDatabase();
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'owner@example.test' } });
    expect(admin.role).toBe('ADMIN');
    expect(await verifyPassword(admin.passwordHash!, 'first-strong-password')).toBe(true);

    process.env.ADMIN_PASSWORD = 'a-different-password';
    await bootstrapDatabase();
    const again = await prisma.user.findUniqueOrThrow({ where: { email: 'owner@example.test' } });
    expect(again.passwordHash).toBe(admin.passwordHash);
  });

  it('refuses a weak admin password', async () => {
    process.env.ADMIN_EMAIL = 'owner@example.test';
    process.env.ADMIN_PASSWORD = 'short';
    await bootstrapDatabase();
    expect(await prisma.user.count()).toBe(0);
  });
});
