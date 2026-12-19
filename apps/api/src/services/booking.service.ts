import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { logger } from '../middleware/logger.js';
import { getSoldSeats, lockSeats, releaseSeatLock } from './seat-lock.service.js';
import { hasShowStarted, priceSeats, type SeatLayoutTier } from './booking.pricing.js';
import { enqueueBookingConfirmed, enqueueBookingCancelled } from '../events/producers.js';
import { nudgeOutbox } from '../events/outbox.js';
import type { CreateBookingInput } from '../schemas/booking.schemas.js';

// ═══════════════════════════════════════════════════════════════════════════
// Booking lifecycle
//
//   createBooking ─► PENDING ──(payment captured)──► CONFIRMED ──► CANCELLED
//                       │                                  ▲        (refund)
//                       └──(15 min, cron)──► EXPIRED ──────┘
//                                         (a late payment can still confirm
//                                          if the seats are still free)
//
// Confirmation only happens through a verified payment (payment.service).
// ═══════════════════════════════════════════════════════════════════════════

export interface ServiceError {
  code: string;
  message: string;
  seats?: string[];
}

export type ServiceResult<T> = { success: true; data: T } | { success: false; error: ServiceError };

const bookingInclude = {
  showtime: {
    include: {
      screen: {
        include: {
          theater: { select: { name: true, city: true, address: true } },
        },
      },
    },
  },
} satisfies Prisma.BookingInclude;

export type BookingWithShowtime = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

const withUser = {
  ...bookingInclude,
  user: { select: { email: true, name: true } },
} satisfies Prisma.BookingInclude;

type StoredSeat = { id: string; tier: string; price: number };

function seatIdsOf(booking: { seats: Prisma.JsonValue }): string[] {
  return ((booking.seats as StoredSeat[] | null) ?? []).map((s) => s.id);
}

// Format: BYS-XXXXXX (6 alphanumeric chars)
function generateBookingId(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = crypto.randomBytes(6);
  let id = 'BYS-';
  for (let i = 0; i < 6; i++) id += chars[bytes[i]! % chars.length];
  return id;
}

function fail(code: string, message: string, seats?: string[]): { success: false; error: ServiceError } {
  return { success: false, error: { code, message, ...(seats ? { seats } : {}) } };
}

// ═══════════════════════════════════════════════════════════════════════════
// Create Booking (PENDING + seat hold)
// ═══════════════════════════════════════════════════════════════════════════
export async function createBooking(
  userId: string,
  input: CreateBookingInput,
): Promise<ServiceResult<BookingWithShowtime & { holdExpiresAt: string }>> {
  const { showtimeId } = input;
  const seatIds = [...new Set(input.seats.map((s) => s.id))];

  const showtime = await prisma.showtime.findUnique({
    where: { id: showtimeId },
    include: { screen: true },
  });

  if (!showtime || showtime.status !== 'ACTIVE') {
    return fail('SHOWTIME_NOT_AVAILABLE', 'Showtime not found or not active');
  }
  if (hasShowStarted(showtime.showDate, showtime.showTime)) {
    return fail('SHOWTIME_STARTED', 'This show has already started');
  }

  // Price every seat from the screen layout. Client-sent prices are ignored.
  const { seats, total, invalid } = priceSeats(
    seatIds,
    showtime.screen.seatLayout as unknown as SeatLayoutTier[],
    showtime.screen.cols,
    Number(showtime.priceMultiplier),
  );
  if (invalid.length > 0) {
    return fail('INVALID_SEATS', `Invalid seat IDs: ${invalid.join(', ')}`, invalid);
  }

  const sold = await getSoldSeats(showtimeId, seatIds);
  if (sold.size > 0) {
    const taken = [...sold];
    return fail('SEATS_UNAVAILABLE', `The following seats are already taken: ${taken.join(', ')}`, taken);
  }

  // One open checkout per user per showtime: re-selecting seats replaces the old attempt.
  await supersedePendingBookings(userId, showtimeId);

  const bookingId = generateBookingId();
  const lock = await lockSeats(showtimeId, seatIds, bookingId);
  if (!lock.success) {
    return fail(
      'SEATS_UNAVAILABLE',
      `The following seats are already taken: ${lock.conflictSeats!.join(', ')}`,
      lock.conflictSeats,
    );
  }

  try {
    const booking = await prisma.booking.create({
      data: {
        id: bookingId,
        userId,
        showtimeId,
        movieTmdbId: showtime.movieTmdbId,
        movieTitle: showtime.movieTitle,
        seats: seats as unknown as Prisma.InputJsonValue,
        totalAmount: total,
        status: 'PENDING',
      },
      include: bookingInclude,
    });

    logger.info(`Booking created: ${bookingId}: ${seats.length} seats for "${showtime.movieTitle}" (₹${total})`);
    const holdExpiresAt = new Date(Date.now() + env.SEAT_HOLD_TTL_SECONDS * 1000).toISOString();
    return { success: true, data: { ...booking, holdExpiresAt } };
  } catch (err) {
    await releaseSeatLock(showtimeId, seatIds, bookingId);
    throw err;
  }
}

async function supersedePendingBookings(userId: string, showtimeId: string): Promise<void> {
  const open = await prisma.booking.findMany({
    where: { userId, showtimeId, status: 'PENDING' },
    select: { id: true, seats: true },
  });
  for (const b of open) {
    const updated = await prisma.booking.updateMany({
      where: { id: b.id, status: 'PENDING' },
      data: { status: 'CANCELLED', cancelledAt: new Date(), cancellationReason: 'Replaced by a new seat selection' },
    });
    if (updated.count === 1) await releaseSeatLock(showtimeId, seatIdsOf(b), b.id);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Confirm Booking: internal, called only after a verified payment.
// Idempotent. Seats are claimed in booked_seats inside the same transaction
// as the status change, so a seat can never be sold twice.
// ═══════════════════════════════════════════════════════════════════════════
export async function confirmBooking(
  bookingId: string,
): Promise<ServiceResult<{ booking: BookingWithShowtime; alreadyConfirmed: boolean }>> {
  let alreadyConfirmed = false;

  try {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.booking.updateMany({
        where: { id: bookingId, status: { in: ['PENDING', 'EXPIRED'] } },
        data: { status: 'CONFIRMED', cancelledAt: null, cancellationReason: null },
      });

      if (updated.count === 0) {
        const current = await tx.booking.findUnique({ where: { id: bookingId }, select: { status: true } });
        if (!current) throw new BookingError('BOOKING_NOT_FOUND', 'Booking not found');
        if (current.status === 'CONFIRMED') {
          alreadyConfirmed = true;
          return;
        }
        throw new BookingError('INVALID_STATUS', `Cannot confirm a booking with status: ${current.status}`);
      }

      const booking = await tx.booking.findUniqueOrThrow({
        where: { id: bookingId },
        select: { showtimeId: true, seats: true, showtime: { select: { bookedSeats: true } } },
      });
      const seatIds = seatIdsOf(booking);

      const simulated = new Set((booking.showtime.bookedSeats as string[] | null) ?? []);
      const clash = seatIds.filter((s) => simulated.has(s));
      if (clash.length > 0) throw new BookingError('SEATS_TAKEN', 'Seats were sold to someone else', clash);

      // PK (showtime_id, seat_id) rejects any seat that is already sold
      await tx.bookedSeat.createMany({
        data: seatIds.map((seatId) => ({ showtimeId: booking.showtimeId, seatId, bookingId })),
      });

      // The ticket email event commits together with the confirmation
      const full = await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: withUser });
      await enqueueBookingConfirmed(tx, full, full.user);
    });
  } catch (err) {
    if (err instanceof BookingError) return fail(err.code, err.message, err.seats);
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return fail('SEATS_TAKEN', 'One or more seats were sold to someone else');
    }
    throw err;
  }

  const booking = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId }, include: bookingInclude });

  if (!alreadyConfirmed) {
    await releaseSeatLock(booking.showtimeId, seatIdsOf(booking), bookingId).catch((e) =>
      logger.warn(`Hold cleanup failed for ${bookingId}: ${String(e)}`),
    );
    logger.info(`Booking confirmed: ${bookingId}`);
    nudgeOutbox();
  }

  return { success: true, data: { booking, alreadyConfirmed } };
}

class BookingError extends Error {
  constructor(public code: string, message: string, public seats?: string[]) {
    super(message);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Cancel Booking: releases holds and sold seats. Refunds are handled by the
// payment service, which calls this after money has been returned.
// ═══════════════════════════════════════════════════════════════════════════
export async function cancelBooking(
  bookingId: string,
  reason: string,
  opts: { refundId?: string } = {},
): Promise<ServiceResult<{ booking: BookingWithShowtime; previousStatus: string }>> {
  const existing = await prisma.booking.findUnique({ where: { id: bookingId } });
  if (!existing) return fail('BOOKING_NOT_FOUND', 'Booking not found');
  if (existing.status === 'CANCELLED') return fail('ALREADY_CANCELLED', 'Booking is already cancelled');

  const changed = await prisma.$transaction(async (tx) => {
    const res = await tx.booking.updateMany({
      where: { id: bookingId, status: existing.status },
      data: { status: 'CANCELLED', cancelledAt: new Date(), cancellationReason: reason },
    });
    if (res.count !== 1) return false;
    await tx.bookedSeat.deleteMany({ where: { bookingId } });

    // Tell the customer when they had a ticket or when money is coming back
    if (existing.status === 'CONFIRMED' || opts.refundId) {
      const full = await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: withUser });
      await enqueueBookingCancelled(tx, full, full.user, {
        previousStatus: existing.status,
        reason,
        ...(opts.refundId ? { refundId: opts.refundId } : {}),
      });
    }
    return res.count === 1;
  });
  if (!changed) return fail('CONCURRENT_UPDATE', 'Booking changed while cancelling, please retry');

  await releaseSeatLock(existing.showtimeId, seatIdsOf(existing), bookingId);

  const booking = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId }, include: bookingInclude });
  logger.info(`Booking cancelled: ${bookingId} (${reason})`);

  nudgeOutbox();

  return { success: true, data: { booking, previousStatus: existing.status } };
}

// ═══════════════════════════════════════════════════════════════════════════
// Expire PENDING bookings that were never paid. Called by cron.
// ═══════════════════════════════════════════════════════════════════════════
export async function expireStaleBookings(olderThan: Date): Promise<number> {
  const stale = await prisma.booking.findMany({
    where: { status: 'PENDING', bookedAt: { lt: olderThan } },
    select: { id: true, showtimeId: true, seats: true },
  });

  let expired = 0;
  for (const b of stale) {
    const res = await prisma.booking.updateMany({
      where: { id: b.id, status: 'PENDING' },
      data: { status: 'EXPIRED', cancellationReason: 'Payment not completed in time' },
    });
    if (res.count === 1) {
      expired++;
      await releaseSeatLock(b.showtimeId, seatIdsOf(b), b.id);
    }
  }
  if (expired > 0) logger.info(`Expired ${expired} unpaid bookings`);
  return expired;
}
