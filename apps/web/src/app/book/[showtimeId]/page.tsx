"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { api, ApiError } from "@/lib/api";
import { TMDB_IMAGE } from "@/lib/constants";
import { openRazorpayCheckout, type PaymentOrder } from "@/lib/razorpay";
import { showClock, showDay } from "@/lib/showtimes";
import type { Movie } from "@/lib/types";
import { useRecaptcha } from "@/hooks/useRecaptcha";
import { useAuthStore } from "@/stores/auth.store";
import { CheckoutBar, CheckoutPanel } from "@/components/auditorium/Checkout";
import { SeatMap, SeatShape } from "@/components/auditorium/SeatMap";
import { findSeat, type Seat, type SeatRow } from "@/components/auditorium/seating";
import { useSeatMap } from "@/components/auditorium/useSeatMap";
import { BoardNotice } from "@/components/foyer/BoardNotice";
import { Skeleton, buttonClass } from "@/components/ui";

export default function BookingPage() {
  const params = useParams();
  const showtimeId = params.showtimeId as string;
  const router = useRouter();
  const { isAuthenticated, isHydrated } = useAuthStore();
  const { data, isLoading, selectedSeats, holdSecondsLeft, toggleSeat, startOver } = useSeatMap(showtimeId);
  const still = useFilmStill(data?.showtime.movieTmdbId);
  const [isBooking, setIsBooking] = useState(false);
  const [lookFrom, setLookFrom] = useState<string | null>(null);
  const [lastPicked, setLastPicked] = useState<string | null>(null);
  const { execute: executeRecaptcha } = useRecaptcha();

  // Auth guard
  useEffect(() => {
    if (isHydrated && !isAuthenticated) {
      toast.error("Please login to book tickets");
      router.push(`/auth/login?redirect=${encodeURIComponent(`/book/${showtimeId}`)}`);
    }
  }, [isHydrated, isAuthenticated, router, showtimeId]);

  // Create booking + open Razorpay
  async function handleBooking() {
    if (selectedSeats.length === 0) {
      toast.error("Select at least one seat");
      return;
    }

    setIsBooking(true);
    try {
      const captchaToken = await executeRecaptcha("create_booking");

      const bookingRes = await api.post<{
        id: string;
        totalAmount: string;
        status: string;
      }>("/bookings", {
        showtimeId,
        captchaToken,
        seats: selectedSeats.map((s) => ({
          id: s.id,
          tier: s.tier,
          price: s.price,
        })),
      });

      const booking = bookingRes.data!;
      toast.success(`Booking ${booking.id} is ready to pay`);

      // Create payment order
      const payRes = await api.post<PaymentOrder>("/payments/order", { bookingId: booking.id });

      await startCheckout(payRes.data!, booking.id);
    } catch (err) {
      if (err instanceof ApiError) {
        // Handle seat hold expired — clear selection and refresh
        if (err.code === "SEAT_HOLD_EXPIRED") {
          toast.error("Your seat hold expired. Please select seats again.", { duration: 5000 });
          startOver();
        } else if (err.code === "SEATS_UNAVAILABLE" || err.code === "SEAT_CONFLICT") {
          toast.error("Some seats were taken. Please reselect.", { duration: 5000 });
          startOver();
        } else {
          toast.error(err.message);
        }
      } else {
        toast.error("Booking failed. Please try again.");
      }
      setIsBooking(false);
    }
  }

  async function startCheckout(payment: PaymentOrder, bookingId: string) {
    try {
      await openRazorpayCheckout(payment, bookingId, {
        onPaid: async (response) => {
          try {
            await api.post("/payments/verify", { ...response, bookingId });
            toast.success("Payment received. Your booking is confirmed.");
            router.push(`/bookings/${bookingId}`);
          } catch (err) {
            if (err instanceof ApiError && err.code === "SEATS_NO_LONGER_AVAILABLE") {
              toast.error(err.message, { duration: 8000 });
              startOver();
            } else {
              toast.error(err instanceof ApiError ? err.message : "Payment verification failed");
            }
          }
          setIsBooking(false);
        },
        onDismiss: () => payLater("Payment not completed."),
      });
    } catch {
      payLater("The payment window did not open.");
    }

    // The booking exists and holds its seats, so this page would now show them as
    // taken. The ticket page can still take the payment.
    function payLater(reason: string) {
      toast.error(`${reason} Your seats are held for a few minutes: pay here or cancel.`, { duration: 7000 });
      router.push(`/bookings/${bookingId}`);
    }
  }

  const selection = useMemo(
    () => [...selectedSeats].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })),
    [selectedSeats],
  );

  if (isLoading) {
    return (
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8" aria-busy="true">
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-[60vh] w-full" />
      </div>
    );
  }

  if (!data) {
    return (
      <BoardNotice lines={["No su*ch", "sho*w"]} title="Show not found">
        <p>It may have been cancelled, or it has already started.</p>
        <Link href="/" className={buttonClass()}>See what&apos;s on</Link>
      </BoardNotice>
    );
  }

  const { showtime, seatMap, summary } = data;
  const place = findSeat(seatMap, lookFrom) ?? findSeat(seatMap, lastPicked) ?? findSeat(seatMap, goodSeat(seatMap))!;
  const checkout = { rows: seatMap, still, place, selection, holdSecondsLeft, isBooking, onPay: handleBooking };

  function pick(seat: Seat) {
    toggleSeat(seat);
    setLastPicked(seat.id);
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pt-5 sm:px-6 lg:px-8 lg:pb-12">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-1">
        <div className="min-w-0">
          <h1 className="lettering text-[clamp(2.25rem,5vw,3.5rem)] !font-black [overflow-wrap:anywhere]">{showtime.movieTitle}</h1>
          <p className="mt-1.5 text-ink-soft">
            {showtime.screen.theater.name}, {showtime.screen.name}
          </p>
        </div>
        <div className="flex items-baseline gap-5">
          <p className="font-display text-3xl">
            {showDay(showtime.showDate)}, {showClock(showtime.showTime)}
          </p>
          <button onClick={() => router.back()} className="min-h-11 font-semibold underline underline-offset-4">
            Change show
          </button>
        </div>
      </header>

      <div className="mt-3 grid gap-x-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="-mx-4 min-w-0 sm:mx-0">
          <SeatMap rows={seatMap} selected={new Set(selectedSeats.map((s) => s.id))} still={still} onToggle={pick} onLookFrom={setLookFrom} />
          <div className="mx-4 mb-6 mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-line pt-4 text-[15px] sm:mx-0">
            <Key status="available" selected label="Yours" />
            <Key status="held" label="Held by someone" />
            <Key status="booked" label="Sold" />
            <p className="text-ink-soft">
              Available: {summary.available}. Updates every 30 seconds.
            </p>
          </div>
        </div>
        <CheckoutPanel {...checkout} onRemove={toggleSeat} />
      </div>
      <CheckoutBar {...checkout} onRemove={toggleSeat} />
    </div>
  );
}

/** A picture to put on the screen: the film's backdrop, if the listings have one. */
function useFilmStill(tmdbId: number | undefined): string | null {
  const [still, setStill] = useState<string | null>(null);
  useEffect(() => {
    if (!tmdbId) return;
    api
      .get<{ movies: Movie[] }>("/movies/now-showing")
      .then((res) => {
        const backdrop = res.data?.movies.find((m) => m.tmdbId === tmdbId)?.backdrop;
        if (backdrop) setStill(TMDB_IMAGE.backdrop(backdrop));
      })
      .catch(() => {}); // the screen just stays blank
  }, [tmdbId]);
  return still;
}

/** Where the preview starts: the middle of a row two thirds of the way back. */
function goodSeat(rows: SeatRow[]): string | null {
  const seats = rows[Math.floor(rows.length * 0.6)]?.seats ?? [];
  return seats[Math.floor(seats.length / 2)]?.id ?? null;
}

function Key({ status, selected = false, label }: { status: Seat["status"]; selected?: boolean; label: string }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="block h-7 w-7" aria-hidden="true">
        <SeatShape seat={{ id: "", tier: "", status }} selected={selected} />
      </span>
      {label}
    </span>
  );
}
