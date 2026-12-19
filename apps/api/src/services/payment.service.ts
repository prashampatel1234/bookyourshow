import Razorpay from 'razorpay';
import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { redis } from '../config/redis.js';
import { logger } from '../middleware/logger.js';
import { AppError } from '../middleware/errorHandler.js';
import { cancelBooking, confirmBooking } from './booking.service.js';
import { lockSeats } from './seat-lock.service.js';
import { hasShowStarted } from './booking.pricing.js';
import { enqueuePaymentVerified, enqueuePaymentRefunded } from '../events/producers.js';
import type { VerifyPaymentInput } from '../schemas/payment.schemas.js';

// ═══════════════════════════════════════════════════════════════════════════
// Payments (Razorpay)
//
//   POST /payments/order    → Razorpay order for a PENDING booking
//   POST /payments/verify   → checkout callback (browser)        ┐ both end in
//   POST /payments/webhook  → payment.captured / order.paid      ┘ settleCapturedPayment()
//   POST /payments/:id/refund
//
// settleCapturedPayment is idempotent, so the browser callback and the
// webhook can both arrive (in any order, even concurrently) safely. If the
// money arrives but the seats are gone, the payment is refunded automatically.
// ═══════════════════════════════════════════════════════════════════════════

let razorpayClient: Razorpay | null = null;
function razorpay(): Razorpay {
  if (!razorpayClient) {
    razorpayClient = new Razorpay({ key_id: env.RAZORPAY_KEY_ID || '', key_secret: env.RAZORPAY_KEY_SECRET || '' });
  }
  return razorpayClient;
}

export function isLiveKey(): boolean {
  return (env.RAZORPAY_KEY_ID || '').startsWith('rzp_live_');
}

function paymentsDisabledReason(): string | null {
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return 'Razorpay keys are not configured';
  // Portfolio project: Razorpay runs in test mode only. Live keys move real money.
  if (isLiveKey()) return 'Live Razorpay keys are not allowed: this project runs in test mode only (use rzp_test_ keys)';
  return null;
}

// Called at startup: make a dangerous configuration impossible to miss.
export function assertPaymentConfigSafe(): void {
  const reason = paymentsDisabledReason();
  if (reason) logger.error(`💳 Payments disabled: ${reason}`);
  else logger.info('💳 Razorpay ready (test mode)');
  if (!env.RAZORPAY_WEBHOOK_SECRET) logger.warn('💳 RAZORPAY_WEBHOOK_SECRET not set: webhook endpoint disabled');
}

// Format: PAY-XXXXXXXXXXXX
function generatePaymentId(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = crypto.randomBytes(12);
  let id = 'PAY-';
  for (let i = 0; i < 12; i++) id += chars[bytes[i]! % chars.length];
  return id;
}

// The Razorpay SDK rejects with plain objects ({ statusCode, error: { description } }),
// not Error instances. Turn them into a clear 502 instead of a generic 500.
async function gateway<T>(action: string, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (err: any) {
    if (err instanceof AppError) throw err;
    const description = err?.error?.description ?? err?.message ?? 'unknown error';
    logger.error(`Razorpay ${action} failed (${err?.statusCode ?? '?'}): ${description} ${JSON.stringify(err?.error ?? {})}`);
    throw new AppError(
      `Payment provider could not ${action} right now (${description}). Nothing was changed; please try again later.`,
      502,
      'PAYMENT_GATEWAY_ERROR',
    );
  }
}

export function hmacSha256Hex(secret: string, data: string | Buffer): string {
  return crypto.createHmac('sha256', secret).update(data).digest('hex');
}

export function safeEqualHex(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

// ═══════════════════════════════════════════════════════════════════════════
// 1. Create Razorpay order
// ═══════════════════════════════════════════════════════════════════════════
interface PaymentOrder {
  order: { id: string; amount: number | string; currency: string };
  paymentId: string;
  key: string | undefined;
}

export async function createPaymentOrder(bookingId: string, userId: string): Promise<PaymentOrder> {
  const disabled = paymentsDisabledReason();
  if (disabled) throw new AppError(disabled, 503, 'PAYMENTS_DISABLED');

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { showtime: { select: { showDate: true, showTime: true } }, payment: true },
  });
  if (!booking) throw new AppError('Booking not found', 404, 'BOOKING_NOT_FOUND');
  if (booking.userId !== userId) throw new AppError('Not your booking', 403, 'FORBIDDEN');
  if (booking.status !== 'PENDING') {
    throw new AppError(`Cannot pay for a booking in ${booking.status} status`, 400, 'INVALID_BOOKING_STATUS');
  }
  if (hasShowStarted(booking.showtime.showDate, booking.showtime.showTime)) {
    throw new AppError('This show has already started', 400, 'SHOWTIME_STARTED');
  }

  // Re-assert the hold and extend it for the checkout window. Re-entrant for
  // this booking, so it also recovers a hold that lapsed while nobody took the seats.
  const seatIds = (booking.seats as Array<{ id: string }>).map((s) => s.id);
  const hold = await lockSeats(booking.showtimeId, seatIds, booking.id, env.PAYMENT_HOLD_TTL_SECONDS);
  if (!hold.success) {
    await cancelBooking(booking.id, 'Seat hold expired before payment');
    throw new AppError('Your seat hold has expired. Please select seats again.', 410, 'SEAT_HOLD_EXPIRED');
  }

  if (booking.payment?.status === 'CREATED') {
    return {
      order: {
        id: booking.payment.razorpayOrderId,
        amount: Math.round(Number(booking.payment.amount) * 100),
        currency: booking.payment.currency,
      },
      paymentId: booking.payment.id,
      key: env.RAZORPAY_KEY_ID,
    };
  }
  if (booking.payment) {
    throw new AppError(`Payment already ${booking.payment.status.toLowerCase()}`, 409, 'PAYMENT_EXISTS');
  }

  const amountInPaise = Math.round(Number(booking.totalAmount) * 100);
  const order = await gateway('create the order', () => razorpay().orders.create({
    amount: amountInPaise,
    currency: 'INR',
    receipt: `receipt_${bookingId}`,
    notes: { bookingId, userId, movieTitle: booking.movieTitle },
  }));

  let payment;
  try {
    payment = await prisma.payment.create({
      data: {
        id: generatePaymentId(),
        bookingId,
        razorpayOrderId: order.id,
        amount: Number(booking.totalAmount),
        currency: 'INR',
        status: 'CREATED',
      },
    });
  } catch (err) {
    // A double click can send two requests at once. The unique bookingId lets one win;
    // the other returns the winner's order, and its own unpaid Razorpay order just lapses.
    if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') throw err;
    return createPaymentOrder(bookingId, userId);
  }

  logger.info(`Razorpay order ${order.id} created for ${bookingId} (₹${booking.totalAmount})`);
  return {
    order: { id: order.id, amount: order.amount, currency: order.currency },
    paymentId: payment.id,
    key: env.RAZORPAY_KEY_ID,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// 2a. Browser callback after Razorpay checkout
// ═══════════════════════════════════════════════════════════════════════════
export async function verifyPayment(payload: VerifyPaymentInput, userId: string) {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, bookingId } = payload;

  if (!env.RAZORPAY_KEY_SECRET) throw new AppError('Payments are not configured', 503, 'PAYMENTS_DISABLED');
  const expected = hmacSha256Hex(env.RAZORPAY_KEY_SECRET, `${razorpay_order_id}|${razorpay_payment_id}`);
  if (!safeEqualHex(expected, razorpay_signature)) {
    logger.warn(`Invalid payment signature for order ${razorpay_order_id}`);
    throw new AppError('Payment verification failed: invalid signature', 400, 'INVALID_SIGNATURE');
  }

  const payment = await prisma.payment.findFirst({
    where: { razorpayOrderId: razorpay_order_id, bookingId },
    include: { booking: { select: { userId: true } } },
  });
  if (!payment) throw new AppError('Payment record not found for this order', 404, 'PAYMENT_NOT_FOUND');
  if (payment.booking.userId !== userId) throw new AppError('Not your payment', 403, 'FORBIDDEN');

  const result = await settleCapturedPayment({
    orderId: razorpay_order_id,
    razorpayPaymentId: razorpay_payment_id,
    signature: razorpay_signature,
    source: 'checkout',
  });

  if (result.outcome === 'refunded') {
    throw new AppError(
      'Payment received, but the seats were taken before it completed. A full refund has been issued.',
      409,
      'SEATS_NO_LONGER_AVAILABLE',
      { refundId: result.refundId },
    );
  }

  return {
    success: true,
    message: result.alreadyProcessed ? 'Payment already verified' : 'Payment successful and booking confirmed',
    booking: result.booking,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// 2b. Razorpay webhook (server-to-server). Covers users who close the tab
// right after paying.
// ═══════════════════════════════════════════════════════════════════════════
export function verifyWebhookSignature(rawBody: Buffer, signature: string | undefined): boolean {
  if (!env.RAZORPAY_WEBHOOK_SECRET || !signature) return false;
  return safeEqualHex(hmacSha256Hex(env.RAZORPAY_WEBHOOK_SECRET, rawBody), signature);
}

export async function handleWebhookEvent(event: any): Promise<{ handled: boolean; outcome?: string }> {
  const type: string = event?.event ?? '';
  const entity = event?.payload?.payment?.entity;

  if ((type === 'payment.captured' || type === 'order.paid') && entity?.order_id && entity?.id) {
    const result = await settleCapturedPayment({
      orderId: entity.order_id,
      razorpayPaymentId: entity.id,
      method: entity.method,
      source: `webhook:${type}`,
    });
    return { handled: true, outcome: result.outcome };
  }

  if (type === 'payment.failed' && entity?.order_id) {
    logger.info(`Payment failed for order ${entity.order_id}: ${entity.error_description ?? 'unknown reason'}`);
    return { handled: true, outcome: 'failed' };
  }

  return { handled: false };
}

// ═══════════════════════════════════════════════════════════════════════════
// Shared settlement: mark captured, confirm booking, or refund if seats lost
// ═══════════════════════════════════════════════════════════════════════════
type SettleResult =
  | { outcome: 'confirmed'; booking: unknown; alreadyProcessed: boolean }
  | { outcome: 'refunded'; refundId: string | null; alreadyProcessed: boolean };

export async function settleCapturedPayment(input: {
  orderId: string;
  razorpayPaymentId: string;
  signature?: string;
  method?: string;
  source: string;
}): Promise<SettleResult> {
  const payment = await prisma.payment.findFirst({
    where: { razorpayOrderId: input.orderId },
    include: { booking: { select: { userId: true } } },
  });
  if (!payment) throw new AppError('Payment record not found for this order', 404, 'PAYMENT_NOT_FOUND');

  if (payment.status === 'REFUNDED') {
    return { outcome: 'refunded', refundId: payment.refundId, alreadyProcessed: true };
  }

  // Only the first caller flips CREATED → CAPTURED
  const firstCapture = await prisma.$transaction(async (tx) => {
    const won = await tx.payment.updateMany({
      where: { id: payment.id, status: 'CREATED' },
      data: {
        status: 'CAPTURED',
        razorpayPaymentId: input.razorpayPaymentId,
        ...(input.signature ? { razorpaySignature: input.signature } : {}),
        ...(input.method ? { method: input.method } : {}),
        capturedAt: new Date(),
      },
    });
    if (won.count !== 1) return false;
    await enqueuePaymentVerified(tx, {
      paymentId: payment.id,
      bookingId: payment.bookingId,
      userId: payment.booking.userId,
      amount: Number(payment.amount),
      razorpayPaymentId: input.razorpayPaymentId,
    });
    return true;
  });

  const confirmed = await confirmBooking(payment.bookingId);
  if (confirmed.success) {
    if (firstCapture) {
      logger.info(`Payment ${payment.id} captured via ${input.source}; booking ${payment.bookingId} confirmed`);
    }
    return { outcome: 'confirmed', booking: confirmed.data.booking, alreadyProcessed: !firstCapture };
  }

  // Money is in, but the booking can't be honoured → give it back.
  logger.warn(`Booking ${payment.bookingId} not confirmable (${confirmed.error.code}); refunding ${payment.id}`);
  const refund = await refundCapturedPayment(payment.id, `Auto-refund: ${confirmed.error.message}`);
  return { outcome: 'refunded', refundId: refund.refundId, alreadyProcessed: refund.alreadyRefunded };
}

// ═══════════════════════════════════════════════════════════════════════════
// 3. Customer-initiated refund (cancel a paid booking before the show)
// ═══════════════════════════════════════════════════════════════════════════
export async function refundPayment(paymentId: string, userId: string) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: { booking: { include: { showtime: { select: { showDate: true, showTime: true } } } } },
  });
  if (!payment) throw new AppError('Payment not found', 404, 'PAYMENT_NOT_FOUND');
  if (payment.booking.userId !== userId) throw new AppError('Not your payment', 403, 'FORBIDDEN');
  if (payment.status !== 'CAPTURED') {
    throw new AppError(`Cannot refund a payment with status: ${payment.status}`, 400, 'INVALID_PAYMENT_STATUS');
  }
  if (hasShowStarted(payment.booking.showtime.showDate, payment.booking.showtime.showTime)) {
    throw new AppError('Bookings cannot be cancelled after the show has started', 400, 'SHOWTIME_STARTED');
  }

  const result = await refundCapturedPayment(paymentId, 'Cancelled by customer');
  return { refundId: result.refundId, amount: Number(payment.amount), status: 'REFUNDED', booking: result.booking };
}

// Refund at Razorpay, record it, cancel the booking. Guarded by a short Redis
// lock plus a conditional DB update so a payment is never refunded twice.
async function refundCapturedPayment(paymentId: string, reason: string) {
  const lockKey = `bys:lock:refund:${paymentId}`;
  const gotLock = await redis.set(lockKey, '1', 'EX', 60, 'NX');
  if (!gotLock) throw new AppError('A refund for this payment is already in progress', 409, 'REFUND_IN_PROGRESS');

  try {
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (payment.status === 'REFUNDED') {
      return { refundId: payment.refundId, alreadyRefunded: true, booking: null };
    }
    if (!payment.razorpayPaymentId) {
      throw new AppError('No Razorpay payment ID on record; cannot refund', 400, 'NO_PAYMENT_ID');
    }

    const refund = await gateway('process the refund', () =>
      razorpay().payments.refund(payment.razorpayPaymentId!, {
        amount: Math.round(Number(payment.amount) * 100),
        notes: { bookingId: payment.bookingId, reason: reason.slice(0, 250) },
      }),
    );

    await prisma.$transaction(async (tx) => {
      const marked = await tx.payment.updateMany({
        where: { id: paymentId, status: { not: 'REFUNDED' } },
        data: { status: 'REFUNDED', refundId: refund.id, refundedAt: new Date() },
      });
      if (marked.count === 1) {
        await enqueuePaymentRefunded(tx, {
          paymentId,
          bookingId: payment.bookingId,
          amount: Number(payment.amount),
          refundId: refund.id,
        });
      }
    });

    const cancelled = await cancelBooking(payment.bookingId, reason, { refundId: refund.id });
    if (!cancelled.success && cancelled.error.code !== 'ALREADY_CANCELLED') {
      logger.error(`Refund ${refund.id} done but booking ${payment.bookingId} not cancelled: ${cancelled.error.message}`);
    }

    logger.info(`Refund ${refund.id} issued for ${paymentId} (${reason})`);


    return { refundId: refund.id, alreadyRefunded: false, booking: cancelled.success ? cancelled.data.booking : null };
  } finally {
    await redis.del(lockKey);
  }
}
