import type { Prisma, PrismaClient } from '@prisma/client';
import { enqueueEvent } from './outbox.js';
import { TOPICS } from './topics.js';

// ═══════════════════════════════════════════════════════════════════════════
// Event builders. Each one writes a versioned event to the outbox using the
// caller's transaction client, so the event commits (or rolls back) together
// with the change it describes. The contract is documented in docs/EVENTS.md
// and mirrored by the DTOs in apps/notification-service.
// ═══════════════════════════════════════════════════════════════════════════

type Db = Prisma.TransactionClient | PrismaClient;

export interface BookingForEvent {
  id: string;
  userId: string;
  movieTitle: string;
  seats: unknown;
  totalAmount: unknown;
  showtime: {
    showDate: Date | string;
    showTime: string;
    screen: { name: string; theater: { name: string; city: string; address?: string | null } };
  };
}

export interface Recipient {
  email: string;
  name: string | null;
}

function bookingFields(b: BookingForEvent, to: Recipient) {
  return {
    bookingId: b.id,
    userId: b.userId,
    userEmail: to.email,
    userName: to.name ?? 'there',
    movieTitle: b.movieTitle,
    seats: b.seats,
    totalAmount: Number(b.totalAmount),
    showDate: b.showtime.showDate instanceof Date ? b.showtime.showDate.toISOString() : b.showtime.showDate,
    showTime: b.showtime.showTime,
    screen: b.showtime.screen.name,
    theater: b.showtime.screen.theater.name,
    city: b.showtime.screen.theater.city,
    address: b.showtime.screen.theater.address ?? null,
  };
}

export function enqueueBookingConfirmed(db: Db, b: BookingForEvent, to: Recipient) {
  return enqueueEvent(db, TOPICS.BOOKING_CONFIRMED, b.id, bookingFields(b, to));
}

export function enqueueBookingCancelled(
  db: Db,
  b: BookingForEvent,
  to: Recipient,
  info: { previousStatus: string; reason: string; refundId?: string },
) {
  return enqueueEvent(db, TOPICS.BOOKING_CANCELLED, b.id, {
    ...bookingFields(b, to),
    previousStatus: info.previousStatus,
    reason: info.reason,
    refundId: info.refundId ?? null,
  });
}

export function enqueuePaymentVerified(
  db: Db,
  data: { paymentId: string; bookingId: string; userId: string; amount: number; razorpayPaymentId: string },
) {
  return enqueueEvent(db, TOPICS.PAYMENT_VERIFIED, data.bookingId, data);
}

export function enqueuePaymentRefunded(
  db: Db,
  data: { paymentId: string; bookingId: string; amount: number; refundId: string },
) {
  return enqueueEvent(db, TOPICS.PAYMENT_REFUNDED, data.bookingId, data);
}

export function enqueueUserSignup(db: Db, user: { id: string; name: string; email: string }) {
  return enqueueEvent(db, TOPICS.USER_SIGNUP, user.id, { userId: user.id, name: user.name, email: user.email });
}

export function enqueuePasswordReset(
  db: Db,
  data: { userId: string; email: string; name: string | null; resetToken: string },
) {
  // resetToken is scrubbed from the stored row once delivered (see outbox.ts)
  return enqueueEvent(db, TOPICS.USER_PASSWORD_RESET, data.userId, {
    userId: data.userId,
    email: data.email,
    name: data.name ?? 'there',
    resetToken: data.resetToken,
  });
}
