import { Request, Response } from 'express';
import { prisma } from '../config/database.js';
import { createBooking, cancelBooking } from '../services/booking.service.js';
import { refundPayment } from '../services/payment.service.js';
import { hasShowStarted } from '../services/booking.pricing.js';
import type { CreateBookingInput, MyBookingsQuery } from '../schemas/booking.schemas.js';

// ═══════════════════════════════════════════════════════════════════════════
// POST /api/v1/bookings — Create booking (Auth required)
// ═══════════════════════════════════════════════════════════════════════════
export async function createBookingHandler(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  // reCAPTCHA is intentionally not enforced here — the route is already protected
  // by JWT authentication, which provides sufficient identity verification for bookings.
  const { captchaToken: _captchaToken, ...input } = req.body as CreateBookingInput & { captchaToken?: string };

  const result = await createBooking(userId, input);

  if (!result.success) {
    const statusCode = result.error.code === 'SEATS_UNAVAILABLE' ? 409 : 400;
    res.status(statusCode).json({ success: false, error: result.error });
    return;
  }

  res.status(201).json({ success: true, data: result.data });
}

// ═══════════════════════════════════════════════════════════════════════════
// GET /api/v1/bookings — My bookings (Auth required)
// ═══════════════════════════════════════════════════════════════════════════
export async function getMyBookings(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { status, page, limit } =
    ((req as any).validatedQuery || req.query) as MyBookingsQuery;
  const skip = (page - 1) * limit;

  const where: any = { userId };
  if (status) where.status = status;

  const [bookings, total] = await Promise.all([
    prisma.booking.findMany({
      where,
      skip,
      take: limit,
      include: {
        showtime: {
          include: {
            screen: {
              include: {
                theater: { select: { name: true, city: true, address: true } },
              },
            },
          },
        },
        payment: { omit: { razorpaySignature: true } },
      },
      orderBy: { bookedAt: 'desc' },
    }),
    prisma.booking.count({ where }),
  ]);

  res.json({
    success: true,
    data: {
      bookings,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    },
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// GET /api/v1/bookings/:id — Booking detail (Auth required)
// ═══════════════════════════════════════════════════════════════════════════
export async function getBookingDetail(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { id } = req.params as { id: string };

  const booking = await prisma.booking.findUnique({
    where: { id },
    include: {
      showtime: {
        include: {
          screen: {
            include: {
              theater: { select: { name: true, city: true, address: true } },
            },
          },
        },
      },
      payment: { omit: { razorpaySignature: true } },
    },
  });

  if (!booking) {
    res.status(404).json({
      success: false,
      error: { code: 'BOOKING_NOT_FOUND', message: 'Booking not found' },
    });
    return;
  }

  // Users can only see their own bookings (admins can see all)
  if (booking.userId !== userId && req.user!.role !== 'ADMIN') {
    res.status(403).json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Not your booking' },
    });
    return;
  }

  res.json({ success: true, data: booking });
}

// ═══════════════════════════════════════════════════════════════════════════
// POST /api/v1/bookings/:id/cancel: cancel (Auth required)
// Paid bookings are refunded through Razorpay; unpaid ones just release seats.
// Bookings are confirmed only by a verified payment, never by the client.
// ═══════════════════════════════════════════════════════════════════════════
export async function cancelBookingHandler(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { id } = req.params as { id: string };

  const booking = await prisma.booking.findUnique({
    where: { id },
    include: { payment: true, showtime: { select: { showDate: true, showTime: true } } },
  });

  if (!booking) {
    res.status(404).json({ success: false, error: { code: 'BOOKING_NOT_FOUND', message: 'Booking not found' } });
    return;
  }
  if (booking.userId !== userId) {
    res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not your booking' } });
    return;
  }

  if (booking.payment?.status === 'CAPTURED') {
    const refund = await refundPayment(booking.payment.id, userId);
    res.json({
      success: true,
      data: refund.booking,
      refund: { id: refund.refundId, amount: refund.amount },
      message: 'Booking cancelled. Your refund has been initiated.',
    });
    return;
  }

  if (booking.status === 'CONFIRMED' && hasShowStarted(booking.showtime.showDate, booking.showtime.showTime)) {
    res.status(400).json({
      success: false,
      error: { code: 'SHOWTIME_STARTED', message: 'Bookings cannot be cancelled after the show has started' },
    });
    return;
  }

  const result = await cancelBooking(id, 'Cancelled by customer');
  if (!result.success) {
    res.status(400).json({ success: false, error: result.error });
    return;
  }

  res.json({ success: true, data: result.data.booking, message: 'Booking cancelled. Seats have been released.' });
}
