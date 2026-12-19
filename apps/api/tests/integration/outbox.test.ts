import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/email-notification.service.js', () => ({
  sendBookingConfirmationEmail: vi.fn(async () => undefined),
  sendBookingCancellationEmail: vi.fn(async () => undefined),
  sendPasswordResetEmail: vi.fn(async () => undefined),
}));

import { prisma } from '../../src/config/database.js';
import { redis } from '../../src/config/redis.js';
import { OUTBOX, backoffMs, enqueueEvent, outboxStats, relayOnce, type RelayDeps } from '../../src/events/outbox.js';
import { enqueuePasswordReset } from '../../src/events/producers.js';
import { TOPICS } from '../../src/events/topics.js';
import { resetStores } from '../helpers/fixtures.js';

beforeEach(async () => {
  await resetStores();
});

afterAll(async () => {
  await prisma.$disconnect();
  await redis.quit();
});

// A relay whose Kafka and direct-email paths are fakes we control
function fakeDeps(over: Partial<RelayDeps> = {}) {
  const published: { topic: string; key: string; id: string }[] = [];
  const directed: Record<string, unknown>[] = [];
  const deps: RelayDeps = {
    kafkaReady: () => true,
    kafkaConfigured: () => true,
    publish: async (r) => {
      published.push({ topic: r.topic, key: r.key, id: r.id });
    },
    direct: {
      [TOPICS.BOOKING_CONFIRMED]: async (p) => {
        directed.push(p);
      },
    },
    ...over,
  };
  return { deps, published, directed };
}

const row = (id: string) => prisma.outboxEvent.findUniqueOrThrow({ where: { id } });
// Skip the back-off wait so the next relay pass retries immediately
const makeDue = (id: string) => prisma.outboxEvent.update({ where: { id }, data: { availableAt: new Date(0) } });

describe('transactional outbox', () => {
  it('writes nothing when the surrounding transaction rolls back', async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        await enqueueEvent(tx, TOPICS.USER_SIGNUP, 'u1', { userId: 'u1' });
        throw new Error('business rule failed');
      }),
    ).rejects.toThrow('business rule failed');
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('publishes due events in order, with the row id as the event id, and marks them sent', async () => {
    const a = await enqueueEvent(prisma, TOPICS.USER_SIGNUP, 'u1', { n: 1 });
    // Order is by creation time (millisecond precision): make sure the two differ
    await new Promise((res) => setTimeout(res, 5));
    const b = await enqueueEvent(prisma, TOPICS.USER_SIGNUP, 'u2', { n: 2 });
    const { deps, published } = fakeDeps();

    expect(await relayOnce(deps)).toBe(2);
    expect(published.map((p) => p.id)).toEqual([a, b]);
    expect(await row(a)).toMatchObject({ status: 'SENT', deliveredVia: 'kafka', attempts: 0 });

    // Nothing left to do
    expect(await relayOnce(deps)).toBe(0);
    expect(published).toHaveLength(2);
  });

  it('backs off after a Kafka failure instead of retrying in a hot loop', async () => {
    const id = await enqueueEvent(prisma, TOPICS.USER_SIGNUP, 'u1', {});
    const { deps } = fakeDeps({ publish: async () => Promise.reject(new Error('broker down')) });

    expect(await relayOnce(deps)).toBe(0);
    const r = await row(id);
    expect(r).toMatchObject({ status: 'PENDING', attempts: 1, lastError: 'broker down' });
    expect(r.availableAt.getTime()).toBeGreaterThan(Date.now());

    // Not due yet → not touched again
    expect(await relayOnce(deps)).toBe(0);
    expect((await row(id)).attempts).toBe(1);
    expect(backoffMs(1)).toBe(1000);
    expect(backoffMs(20)).toBe(OUTBOX.MAX_BACKOFF_MS);
  });

  it('sends emails directly once Kafka has failed enough times', async () => {
    const id = await enqueueEvent(prisma, TOPICS.BOOKING_CONFIRMED, 'BYS-1', { bookingId: 'BYS-1' });
    const { deps, directed } = fakeDeps({ publish: async () => Promise.reject(new Error('broker down')) });

    for (let i = 1; i < OUTBOX.FALLBACK_AFTER; i++) {
      expect(await relayOnce(deps)).toBe(0);
      await makeDue(id);
    }
    expect(directed).toHaveLength(0);

    expect(await relayOnce(deps)).toBe(1);
    expect(directed).toEqual([{ bookingId: 'BYS-1' }]);
    expect(await row(id)).toMatchObject({ status: 'SENT', deliveredVia: 'direct' });
  });

  it('gives up on a hanging Kafka send and stops waiting on the broker for the rest of the batch', async () => {
    const ids = await Promise.all([1, 2, 3].map((n) => enqueueEvent(prisma, TOPICS.USER_SIGNUP, `u${n}`, {})));
    let calls = 0;
    const hang = () => new Promise<void>(() => undefined); // never settles
    const { deps } = fakeDeps({ publish: async () => { calls++; return hang(); }, publishTimeoutMs: 50 });

    expect(await relayOnce(deps)).toBe(0);
    expect(calls).toBe(1); // only the first row waited on the broker
    for (const id of ids) expect((await row(id)).attempts).toBe(1);
    const errors = await Promise.all(ids.map(async (id) => (await row(id)).lastError));
    expect(errors.sort()).toEqual(['Kafka publish timed out', 'Kafka unavailable', 'Kafka unavailable']);
  });

  it('parks an event as FAILED after the last attempt when there is no fallback', async () => {
    const id = await enqueueEvent(prisma, TOPICS.USER_SIGNUP, 'u1', {});
    const { deps } = fakeDeps({ kafkaReady: () => false });

    for (let i = 0; i < OUTBOX.MAX_ATTEMPTS; i++) {
      await relayOnce(deps);
      await makeDue(id);
    }
    expect(await row(id)).toMatchObject({ status: 'FAILED', attempts: OUTBOX.MAX_ATTEMPTS });
    expect(await outboxStats()).toMatchObject({ pending: 0, failed: 1 });

    // FAILED rows are never picked up again
    const { deps: healthy, published } = fakeDeps();
    expect(await relayOnce(healthy)).toBe(0);
    expect(published).toHaveLength(0);
  });

  it('delivers directly (or drops consumer-less events) when the deployment has no Kafka', async () => {
    const email = await enqueueEvent(prisma, TOPICS.BOOKING_CONFIRMED, 'BYS-2', { bookingId: 'BYS-2' });
    const audit = await enqueueEvent(prisma, TOPICS.PAYMENT_VERIFIED, 'BYS-2', {});
    const { deps, directed, published } = fakeDeps({ kafkaConfigured: () => false, kafkaReady: () => false });

    expect(await relayOnce(deps)).toBe(2);
    expect(directed).toHaveLength(1);
    expect(published).toHaveLength(0);
    expect((await row(email)).deliveredVia).toBe('direct');
    expect((await row(audit)).deliveredVia).toBe('none');
  });

  it('removes the password-reset token from the stored row once delivered', async () => {
    const id = await enqueuePasswordReset(prisma, { userId: 'u1', email: 'a@test.local', name: 'A', resetToken: 'secret-token' });
    expect((await row(id)).payload).toMatchObject({ resetToken: 'secret-token' });

    await relayOnce(fakeDeps().deps);
    expect((await row(id)).payload).toMatchObject({ resetToken: '[delivered]', email: 'a@test.local' });
  });

  it('never hands the same event to two relays running at once', async () => {
    const ids = await Promise.all(
      Array.from({ length: 30 }, (_, i) => enqueueEvent(prisma, TOPICS.USER_SIGNUP, `u${i}`, {})),
    );
    const one = fakeDeps();
    const two = fakeDeps();
    // Slow publishes keep both relays' claims open at the same time
    const slow = (sink: typeof one.published): RelayDeps['publish'] => async (r) => {
      await new Promise((res) => setTimeout(res, 5));
      sink.push({ topic: r.topic, key: r.key, id: r.id });
    };

    await Promise.all([
      relayOnce({ ...one.deps, publish: slow(one.published) }),
      relayOnce({ ...two.deps, publish: slow(two.published) }),
    ]);

    const all = [...one.published, ...two.published].map((p) => p.id).sort();
    expect(all).toEqual([...ids].sort());
  });
});
