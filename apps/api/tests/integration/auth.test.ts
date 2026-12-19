import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import { redis } from '../../src/config/redis.js';
import { generateAccessToken, generateRefreshToken, hashPassword, storeRefreshToken } from '../../src/services/auth.service.js';
import { createUser, resetStores } from '../helpers/fixtures.js';

// The bot check calls Google for real
vi.mock('../../src/services/recaptcha.service.js', () => ({ verifyRecaptcha: async () => ({ success: true }) }));

const api = request(app);

beforeEach(resetStores);
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => {
  await prisma.$disconnect();
  await redis.quit();
});

async function signedIn() {
  const { user } = await createUser();
  const payload = { userId: user.id, email: user.email, role: user.role };
  const refreshToken = generateRefreshToken(payload);
  await storeRefreshToken(user.id, refreshToken);
  return { user, refreshToken, auth: { Authorization: `Bearer ${generateAccessToken(payload)}` } };
}

/** Answers Google's token and profile calls. */
function stubGoogle(profile: { email: string; verified_email?: boolean }) {
  vi.stubGlobal('fetch', async (url: string | URL) =>
    Response.json(
      String(url).includes('userinfo')
        ? { id: 'g1', name: 'Real Owner', picture: 'https://example.test/p.png', verified_email: true, ...profile }
        : { access_token: 'google-token' },
    ),
  );
}

/** Goes to Google and back the way a browser does. */
async function googleSignIn() {
  const start = await api.get('/api/v1/auth/google');
  const state = new URL(start.headers.location!).searchParams.get('state');
  const cookie = (start.headers['set-cookie'] as unknown as string[] | undefined)?.map((c) => c.split(';')[0]).join('; ') ?? '';
  return api.get('/api/v1/auth/google/callback').query({ code: 'abc', state }).set('Cookie', cookie);
}

describe('logout', () => {
  it('ends the session for the token the web app sends in the body', async () => {
    const { refreshToken, auth } = await signedIn();
    expect((await api.post('/api/v1/auth/logout').set(auth).send({ refreshToken })).status).toBe(200);
    expect((await api.post('/api/v1/auth/refresh').send({ refreshToken })).status).toBe(401);
  });

  it('works after the 15-minute access token has expired', async () => {
    const { refreshToken } = await signedIn();
    expect((await api.post('/api/v1/auth/logout').send({ refreshToken })).status).toBe(200);
    expect(await prisma.refreshToken.count({ where: { revoked: false } })).toBe(0);
  });

  it('leaves other sessions alone and accepts a missing or broken token', async () => {
    await signedIn();
    for (const body of [undefined, {}, { refreshToken: 'nonsense' }, { refreshToken: { $gt: '' } }]) {
      expect((await api.post('/api/v1/auth/logout').send(body)).status).toBe(200);
    }
    expect(await prisma.refreshToken.count({ where: { revoked: false } })).toBe(1);
  });
});

describe('Google sign-in', () => {
  it('signs in a new customer, and the one-time code works once', async () => {
    stubGoogle({ email: 'new@example.test' });
    const back = await googleSignIn();
    const code = new URL(back.headers.location!).searchParams.get('code');
    expect(code).toBeTruthy();
    expect((await api.post('/api/v1/auth/google/exchange').send({ code })).body.data.user.email).toBe('new@example.test');
    expect((await api.post('/api/v1/auth/google/exchange').send({ code })).status).toBe(400);
  });

  it('refuses a callback that this browser did not start', async () => {
    stubGoogle({ email: 'new@example.test' });
    for (const query of [{ code: 'abc' }, { code: 'abc', state: 'made-up' }]) {
      const res = await api.get('/api/v1/auth/google/callback').query(query);
      expect(res.headers.location).toContain('/auth/login?error=google_failed');
    }
    expect(await prisma.user.count()).toBe(0);
  });

  it('removes a password set by someone who never proved they own the email', async () => {
    const email = 'victim@example.test';
    const password = 'attacker-password-1';
    const squatter = await prisma.user.create({
      data: { name: 'Squatter', email, passwordHash: await hashPassword(password), emailVerified: false },
    });
    await storeRefreshToken(squatter.id, 'squatter-session');

    stubGoogle({ email });
    const code = new URL((await googleSignIn()).headers.location!).searchParams.get('code');
    const session = await api.post('/api/v1/auth/google/exchange').send({ code });
    expect(session.body.data.user.name).toBe('Real Owner');

    const login = await api.post('/api/v1/auth/login').send({ email, password });
    expect(login.status).toBe(401);
    expect(login.body.error.code).toBe('USE_GOOGLE');
    // Only the session that Google sign-in just created is left
    expect(await prisma.refreshToken.count({ where: { revoked: false } })).toBe(1);
  });

  it("keeps a verified customer's password", async () => {
    const email = 'customer@example.test';
    const password = 'customer-password-1';
    await prisma.user.create({ data: { name: 'Customer', email, passwordHash: await hashPassword(password), emailVerified: true } });
    stubGoogle({ email });
    await googleSignIn();
    expect((await api.post('/api/v1/auth/login').send({ email, password })).status).toBe(200);
  });

  it('refuses a Google account whose email is not verified', async () => {
    stubGoogle({ email: 'new@example.test', verified_email: false });
    expect((await googleSignIn()).headers.location).toContain('error=google_failed');
    expect(await prisma.user.count()).toBe(0);
  });
});
