export interface BookedSeat {
  id: string;
  tier: string;
  price: number;
}

export interface BookingDetail {
  id: string;
  movieTitle: string;
  movieTmdbId: number;
  seats: BookedSeat[];
  totalAmount: string;
  status: string;
  bookedAt: string;
  cancelledAt: string | null;
  cancellationReason: string | null;
  showtime: {
    id: string;
    showDate: string;
    showTime: string;
    screen: { name: string; theater: { name: string; city: string; address: string } };
  };
  payment: { razorpayOrderId: string; amount: string; currency: string };
}

export const STATUS_LABEL: Record<string, string> = {
  CONFIRMED: "Confirmed",
  PENDING: "Awaiting payment",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired",
};

export const isVoid = (status: string) => status === "CANCELLED" || status === "EXPIRED";

export function seatOrder<T extends { id: string }>(seats: T[]): T[] {
  return [...seats].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
}
