import {
  sendBookingCancellationEmail,
  sendBookingConfirmationEmail,
  sendPasswordResetEmail,
} from '../services/email-notification.service.js';
import { TOPICS } from './topics.js';

// Fallback for the outbox relay: when Kafka is not configured or keeps failing,
// customer-facing emails are sent straight from the API with the same payload
// the Java notification-service would have received.

type Payload = Record<string, any>;

export const directHandlers: Partial<Record<string, (p: Payload) => Promise<void>>> = {
  [TOPICS.BOOKING_CONFIRMED]: (p) =>
    sendBookingConfirmationEmail({
      userName: p.userName,
      userEmail: p.userEmail,
      bookingId: p.bookingId,
      movieTitle: p.movieTitle,
      showDate: new Date(p.showDate),
      showTime: p.showTime,
      theaterName: p.theater,
      theaterCity: p.city,
      screenName: p.screen,
      seats: p.seats,
      totalAmount: Number(p.totalAmount),
    }),
  [TOPICS.BOOKING_CANCELLED]: (p) =>
    sendBookingCancellationEmail({
      userName: p.userName,
      userEmail: p.userEmail,
      bookingId: p.bookingId,
      movieTitle: p.movieTitle,
      totalAmount: Number(p.totalAmount),
      ...(p.refundId ? { refundId: p.refundId } : {}),
    }),
  [TOPICS.USER_PASSWORD_RESET]: (p) => sendPasswordResetEmail(p.email, p.name, p.resetToken),
};
