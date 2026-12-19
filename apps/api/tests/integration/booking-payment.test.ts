import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

// ── External systems are mocked; Postgres and Redis are real ────────────────
vi.mock('razorpay', async () => {
  const { razorpayMock } = await import('../helpers/mocks.js');
  return {
    default: vi.fn().mockImplementation(function () {
      return {
      orders: { create: razorpayMock.ordersCreate },
      payments: { refund: razorpayMock.paymentsRefund },
      };
    }),
  };
});
vi.mock('../../src/services/email-notification.service.js', () => ({
  sendBookingConfirmationEmail: vi.fn(async () => undefined),
  sendBookingCancellationEmail: vi.fn(async () => undefined),
  sendPasswordResetEmail: vi.fn(async () => undefined),
}));

import app from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import { redis } from '../../src/config/redis.js';
import { confirmBooking, expireStaleBookings } from '../../src/services/booking.service.js';
import { razorpayMock } from '../helpers/mocks.js';
import {
  checkoutSignature,
  createShowtime,
  createUser,
  resetStores,
  webhookSignature,
} from '../helpers/fixtures.js';

const api = request(app);

beforeEach(async () => {
  await resetStores();
  vi.clearAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
  await redis.quit();
});

// ── helpers ──────────────────────────────────────────────────────────────────
async function events(key: string) {
  const rows = await prisma.outboxEvent.findMany({ where: { key }, orderBy: { createdAt: 'asc' } });
  return rows.map((r) => ({ topic: r.topic, payload: r.payload as Record<string, unknown> }));
}

async function book(auth: Record<string, string>, showtimeId: string, seats: string[]) {
  return api
    .post('/api/v1/bookings')
    .set(auth)
    .send({ showtimeId, seats: seats.map((id) => ({ id, tier: 'Classic', price: 1 })) });
}

async function bookAndOrder(auth: Record<string, string>, showtimeId: string, seats: string[]) {
  const b = await book(auth, showtimeId, seats);
  expect(b.status).toBe(201);
  const o = await api.post('/api/v1/payments/order').set(auth).send({ bookingId: b.body.data.id });
  expect(o.status).toBe(201);
  return { bookingId: b.body.data.id as string, orderId: o.body.data.order.id as string };
}

function verify(auth: Record<string, string>, bookingId: string, orderId: string, paymentId = 'pay_test_1') {
  return api
    .post('/api/v1/payments/verify')
    .set(auth)
    .send({
      bookingId,
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: checkoutSignature(orderId, paymentId),
    });
}

function webhook(event: object) {
  const body = JSON.stringify(event);
  return api
    .post('/api/v1/payments/webhook')
    .set('Content-Type', 'application/json')
    .set('x-razorpay-signature', webhookSignature(body))
    .send(body);
}

const bookingStatus = async (id: string) => (await prisma.booking.findUniqueOrThrow({ where: { id } })).status;

// ═════════════════════════════════════════════════════════════════════════════
describe('creating a booking', () => {
  it('requires authentication', async () => {
    const st = await createShowtime();
    const res = await api.post('/api/v1/bookings').send({ showtimeId: st.id, seats: [{ id: 'A1' }] });
    expect(res.status).toBe(401);
  });

  it('prices seats on the server and ignores client-sent prices', async () => {
    const st = await createShowtime({ multiplier: 1.5 });
    const { auth } = await createUser();

    const res = await book(auth, st.id, ['A1', 'J1']);

    expect(res.status).toBe(201);
    expect(Number(res.body.data.totalAmount)).toBe(150 * 1.5 + 450 * 1.5);
    expect(res.body.data.seats).toEqual([
      { id: 'A1', tier: 'Classic', price: 225 },
      { id: 'J1', tier: 'Recliner', price: 675 },
    ]);
    expect(res.body.data.status).toBe('PENDING');
    expect(res.body.data.holdExpiresAt).toBeTruthy();
  });

  it('rejects seats that are not in the layout', async () => {
    const st = await createShowtime();
    const { auth } = await createUser();
    const res = await book(auth, st.id, ['I1']);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_SEATS');
  });

  it('rejects duplicate seats in one request', async () => {
    const st = await createShowtime();
    const { auth } = await createUser();
    const res = await book(auth, st.id, ['A1', 'A1']);
    expect(res.status).toBe(400);
  });

  it('rejects seats that are already sold', async () => {
    const st = await createShowtime({ preBooked: ['C3'] });
    const { auth } = await createUser();
    const res = await book(auth, st.id, ['C3', 'C4']);
    expect(res.status).toBe(409);
    expect(res.body.error.seats).toEqual(['C3']);
  });

  it('rejects shows that have already started', async () => {
    const st = await createShowtime({ daysAhead: -1 });
    const { auth } = await createUser();
    const res = await book(auth, st.id, ['A1']);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('SHOWTIME_STARTED');
  });

  it('lets exactly one of 25 concurrent shoppers hold the same seat', async () => {
    const st = await createShowtime();
    const users = await Promise.all(Array.from({ length: 25 }, (_, i) => createUser(`Racer ${i}`)));

    const results = await Promise.all(users.map(({ auth }) => book(auth, st.id, ['E7', 'E8'])));

    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(24);
  });

  it('replaces a shopper\'s previous unpaid selection for the same show', async () => {
    const st = await createShowtime();
    const alice = await createUser('Alice');
    const bob = await createUser('Bob');

    const first = await book(alice.auth, st.id, ['A1']);
    await book(alice.auth, st.id, ['A2']);

    expect(await bookingStatus(first.body.data.id)).toBe('CANCELLED');
    expect((await book(bob.auth, st.id, ['A1'])).status).toBe(201);
  });

  it('no longer exposes a confirm-without-payment endpoint', async () => {
    const st = await createShowtime();
    const { auth } = await createUser();
    const b = await book(auth, st.id, ['A1']);
    const res = await api.post(`/api/v1/bookings/${b.body.data.id}/confirm`).set(auth);
    expect(res.status).toBe(404);
    expect(await bookingStatus(b.body.data.id)).toBe('PENDING');
  });

  it('shows held and sold seats on the seat map endpoint data', async () => {
    const st = await createShowtime({ preBooked: ['B2'] });
    const { auth } = await createUser();
    await book(auth, st.id, ['B3']);
    const { getUnavailableSeats } = await import('../../src/services/seat-lock.service.js');
    expect(await getUnavailableSeats(st.id)).toEqual({ booked: ['B2'], held: ['B3'] });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe('paying for a booking', () => {
  it('confirms the booking after a valid checkout signature, idempotently', async () => {
    const st = await createShowtime();
    const { auth } = await createUser();
    const { bookingId, orderId } = await bookAndOrder(auth, st.id, ['D4', 'D5']);

    expect(razorpayMock.ordersCreate).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 2 * 225 * 1.5 * 100, currency: 'INR' }),
    );

    const first = await verify(auth, bookingId, orderId);
    expect(first.status).toBe(200);
    expect(await bookingStatus(bookingId)).toBe('CONFIRMED');
    expect(await prisma.bookedSeat.count({ where: { bookingId } })).toBe(2);

    const again = await verify(auth, bookingId, orderId);
    expect(again.status).toBe(200);
    expect(again.body.data.message).toMatch(/already/);
    expect(await prisma.bookedSeat.count({ where: { bookingId } })).toBe(2);

    // Exactly one ticket email event, written with the confirmation
    const ev = await events(bookingId);
    expect(ev.map((e) => e.topic).sort()).toEqual(['bys.booking.confirmed', 'bys.payment.verified']);
    const ticket = ev.find((e) => e.topic === 'bys.booking.confirmed')!.payload;
    expect(ticket).toMatchObject({ bookingId, movieTitle: expect.any(String), totalAmount: 675, userName: 'Test User' });
    expect(ticket.userEmail).toMatch(/@test\.local$/);
  });

  it('reuses the open Razorpay order when checkout is retried', async () => {
    const st = await createShowtime();
    const { auth } = await createUser();
    const { bookingId, orderId } = await bookAndOrder(auth, st.id, ['A1']);
    const retry = await api.post('/api/v1/payments/order').set(auth).send({ bookingId });
    expect(retry.body.data.order.id).toBe(orderId);
    expect(razorpayMock.ordersCreate).toHaveBeenCalledTimes(1);
  });

  it('gives every click the same order when Pay is clicked several times at once', async () => {
    const { auth } = await createUser();
    const st = await createShowtime();
    const b = await book(auth, st.id, ['A1']);
    const clicks = await Promise.all(
      Array.from({ length: 5 }, () => api.post('/api/v1/payments/order').set(auth).send({ bookingId: b.body.data.id })),
    );
    expect(clicks.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    expect(new Set(clicks.map((r) => r.body.data.order.id)).size).toBe(1);
    expect(await prisma.payment.count()).toBe(1);
  });

  it('rejects a forged signature', async () => {
    const st = await createShowtime();
    const { auth } = await createUser();
    const { bookingId, orderId } = await bookAndOrder(auth, st.id, ['A1']);

    const res = await api.post('/api/v1/payments/verify').set(auth).send({
      bookingId,
      razorpay_order_id: orderId,
      razorpay_payment_id: 'pay_fake',
      razorpay_signature: 'f'.repeat(64),
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_SIGNATURE');
    expect(await bookingStatus(bookingId)).toBe('PENDING');
  });

  it('does not let one user settle another user\'s payment', async () => {
    const st = await createShowtime();
    const alice = await createUser('Alice');
    const mallory = await createUser('Mallory');
    const { bookingId, orderId } = await bookAndOrder(alice.auth, st.id, ['A1']);

    const res = await verify(mallory.auth, bookingId, orderId);
    expect(res.status).toBe(403);
  });

  it('runs Razorpay in test mode', async () => {
    const { isLiveKey } = await import('../../src/services/payment.service.js');
    expect(isLiveKey()).toBe(false); // test config uses rzp_test_ keys
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe('Razorpay webhook', () => {
  it('rejects requests without a valid signature', async () => {
    const res = await api
      .post('/api/v1/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', 'nope')
      .send(JSON.stringify({ event: 'payment.captured' }));
    expect(res.status).toBe(400);
  });

  it('confirms the booking when the user closed the tab after paying', async () => {
    const st = await createShowtime();
    const { auth } = await createUser();
    const { bookingId, orderId } = await bookAndOrder(auth, st.id, ['F1']);

    const res = await webhook({
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_wh_1', order_id: orderId, method: 'upi' } } },
    });

    expect(res.status).toBe(200);
    expect(res.body.data.outcome).toBe('confirmed');
    expect(await bookingStatus(bookingId)).toBe('CONFIRMED');
    const payment = await prisma.payment.findUniqueOrThrow({ where: { bookingId } });
    expect(payment.status).toBe('CAPTURED');
    expect(payment.method).toBe('upi');
  });

  it('handles checkout callback and webhook arriving together', async () => {
    const st = await createShowtime();
    const { auth } = await createUser();
    const { bookingId, orderId } = await bookAndOrder(auth, st.id, ['F2']);

    const [cb, wh] = await Promise.all([
      verify(auth, bookingId, orderId, 'pay_both'),
      webhook({ event: 'order.paid', payload: { payment: { entity: { id: 'pay_both', order_id: orderId } } } }),
    ]);

    expect(cb.status).toBe(200);
    expect(wh.status).toBe(200);
    expect(await bookingStatus(bookingId)).toBe('CONFIRMED');
    expect(await prisma.bookedSeat.count({ where: { bookingId } })).toBe(1);
    // The race produces one email, not two
    expect((await events(bookingId)).filter((e) => e.topic === 'bys.booking.confirmed')).toHaveLength(1);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe('late payments and refunds', () => {
  it('confirms an expired booking if its seats are still free', async () => {
    const st = await createShowtime();
    const { auth } = await createUser();
    const { bookingId, orderId } = await bookAndOrder(auth, st.id, ['G1']);

    await expireStaleBookings(new Date(Date.now() + 60 * 60 * 1000));
    expect(await bookingStatus(bookingId)).toBe('EXPIRED');

    const res = await verify(auth, bookingId, orderId);
    expect(res.status).toBe(200);
    expect(await bookingStatus(bookingId)).toBe('CONFIRMED');
    expect(razorpayMock.paymentsRefund).not.toHaveBeenCalled();
  });

  it('auto-refunds a late payment when someone else bought the seats', async () => {
    const st = await createShowtime();
    const slow = await createUser('Slow');
    const fast = await createUser('Fast');

    const late = await bookAndOrder(slow.auth, st.id, ['H5']);
    await expireStaleBookings(new Date(Date.now() + 60 * 60 * 1000)); // slow's hold lapses

    const winner = await bookAndOrder(fast.auth, st.id, ['H5']);
    expect((await verify(fast.auth, winner.bookingId, winner.orderId, 'pay_fast')).status).toBe(200);

    const res = await verify(slow.auth, late.bookingId, late.orderId, 'pay_slow');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SEATS_NO_LONGER_AVAILABLE');
    expect(res.body.error.details.refundId).toMatch(/^rfnd_/);

    expect(razorpayMock.paymentsRefund).toHaveBeenCalledTimes(1);
    expect(razorpayMock.paymentsRefund).toHaveBeenCalledWith('pay_slow', expect.objectContaining({ amount: 300 * 1.5 * 100 })); // row H = Prime Plus
    expect(await bookingStatus(late.bookingId)).toBe('CANCELLED');
    expect(await bookingStatus(winner.bookingId)).toBe('CONFIRMED');

    // A duplicate webhook for the refunded payment does not refund twice
    await webhook({
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_slow', order_id: late.orderId } } },
    });
    expect(razorpayMock.paymentsRefund).toHaveBeenCalledTimes(1);
  });

  it('refunds and frees the seats when a paid booking is cancelled', async () => {
    const st = await createShowtime();
    const alice = await createUser('Alice');
    const bob = await createUser('Bob');
    const { bookingId, orderId } = await bookAndOrder(alice.auth, st.id, ['B9']);
    await verify(alice.auth, bookingId, orderId, 'pay_alice');

    const res = await api.post(`/api/v1/bookings/${bookingId}/cancel`).set(alice.auth);

    expect(res.status).toBe(200);
    expect(res.body.refund.id).toMatch(/^rfnd_/);
    expect(razorpayMock.paymentsRefund).toHaveBeenCalledWith('pay_alice', expect.anything());
    expect(await bookingStatus(bookingId)).toBe('CANCELLED');
    expect(await prisma.bookedSeat.count({ where: { showtimeId: st.id } })).toBe(0);
    expect((await book(bob.auth, st.id, ['B9'])).status).toBe(201);

    const cancelled = (await events(bookingId)).filter((e) => e.topic === 'bys.booking.cancelled');
    expect(cancelled).toHaveLength(1);
    expect(cancelled[0]!.payload).toMatchObject({ previousStatus: 'CONFIRMED', refundId: res.body.refund.id, userName: 'Alice' });
    expect((await events(bookingId)).some((e) => e.topic === 'bys.payment.refunded')).toBe(true);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe('database guarantee (independent of Redis)', () => {
  it('never confirms two bookings for the same seat', async () => {
    const st = await createShowtime();
    const a = await createUser('A');
    const b = await createUser('B');

    // Simulate a lost Redis hold: two PENDING bookings claim the same seat
    const seat = [{ id: 'C1', tier: 'Classic', price: 225 }];
    for (const [id, user] of [['BYS-AAAAA1', a], ['BYS-BBBBB2', b]] as const) {
      await prisma.booking.create({
        data: {
          id, userId: user.user.id, showtimeId: st.id, movieTmdbId: 1, movieTitle: 'Test Movie',
          seats: seat, totalAmount: 225, status: 'PENDING',
        },
      });
    }

    const results = await Promise.all([confirmBooking('BYS-AAAAA1'), confirmBooking('BYS-BBBBB2')]);

    expect(results.filter((r) => r.success)).toHaveLength(1);
    const loser = results.find((r) => !r.success)!;
    expect(!loser.success && loser.error.code).toBe('SEATS_TAKEN');
    expect(await prisma.bookedSeat.count({ where: { showtimeId: st.id, seatId: 'C1' } })).toBe(1);
  });
});
