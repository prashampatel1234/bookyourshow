import cron from 'node-cron';
import { env } from '../config/env.js';
import { logger } from '../middleware/logger.js';
import { expireStaleBookings } from '../services/booking.service.js';

// =========================================================================
// Unpaid booking expiry
// PENDING bookings older than the checkout window (+ a 5-minute buffer)
// become EXPIRED and their seat holds are released. A payment that still
// lands later is handled by payment settlement: it confirms if the seats are
// free, otherwise refunds automatically.
// =========================================================================

export function startBookingExpiryJob(): void {
  const thresholdMs = (env.PAYMENT_HOLD_TTL_SECONDS + 5 * 60) * 1000;

  cron.schedule('*/2 * * * *', () => {
    expireStaleBookings(new Date(Date.now() - thresholdMs)).catch((err) =>
      logger.error('Booking expiry cron error: ' + String(err)),
    );
  });

  logger.info(`Booking expiry cron started (every 2 min, ${thresholdMs / 60000}-min threshold)`);
}
