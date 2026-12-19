"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/lib/api";
import { formatRupees, ticketStock } from "@/lib/constants";
import { minutesOf, shortTheater, showClock } from "@/lib/showtimes";
import { useAuthStore } from "@/stores/auth.store";
import { isVoid, seatOrder, type BookedSeat } from "@/components/booking/types";
import { BoardNotice } from "@/components/foyer/BoardNotice";
import { Button, Skeleton, buttonClass } from "@/components/ui";

interface Booking {
  id: string;
  movieTitle: string;
  movieTmdbId: number;
  seats: BookedSeat[];
  totalAmount: string;
  status: string;
  bookedAt: string;
  showtime: {
    showDate: string;
    showTime: string;
    screen: { name: string; theater: { name: string; city: string } };
  };
}

// On the stub the unpaid state is a call to act, not just a label
const STUB_STATUS: Record<string, string> = { CONFIRMED: "Confirmed", PENDING: "Pay now", CANCELLED: "Cancelled", EXPIRED: "Expired" };

/** showDate is the calendar day in India, and India is UTC+5:30. */
const startsAt = (b: Booking) => new Date(b.showtime.showDate).getTime() + (minutesOf(b.showtime.showTime) - 330) * 60_000;

export default function BookingsPage() {
  const router = useRouter();
  const { isAuthenticated, isHydrated } = useAuthStore();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (isHydrated && !isAuthenticated) {
      router.push("/auth/login");
      return;
    }
  }, [isHydrated, isAuthenticated, router]);

  useEffect(() => {
    if (!isAuthenticated) return;
    async function fetchBookings() {
      setError(null);
      try {
        const res = await api.get<{ bookings: Booking[] }>("/bookings");
        setBookings(res.data?.bookings || []);
      } catch {
        setError("We couldn't load your tickets. The server may be starting up.");
      } finally {
        setIsLoading(false);
      }
    }
    fetchBookings();
  }, [isAuthenticated, reload]);

  const [now] = useState(() => Date.now()); // fixed per visit; avoids an impure render
  const upcoming = bookings.filter((b) => !isVoid(b.status) && startsAt(b) > now).sort((a, b) => startsAt(a) - startsAt(b));
  const past = bookings.filter((b) => !upcoming.includes(b));

  if (!isLoading && error) {
    return (
      <BoardNotice lines={["Back in", "fi*ve mi*ns"]} title="Tickets could not be loaded">
        <p>{error}</p>
        <Button onClick={() => { setIsLoading(true); setError(null); setReload((n) => n + 1); }}>Try again</Button>
      </BoardNotice>
    );
  }

  if (!isLoading && bookings.length === 0) {
    return (
      <BoardNotice lines={["No tic*k*ets", "y*et"]} title="My tickets: none yet">
        <p>Tickets you book are kept here, with a code to show at the door.</p>
        <Link href="/" className={buttonClass()}>See what&apos;s on</Link>
      </BoardNotice>
    );
  }

  return (
    <div className="mx-auto min-h-[70vh] max-w-5xl px-4 pb-20 pt-8 sm:px-6 lg:px-8">
      <h1 className="font-display text-6xl !font-black sm:text-7xl">My tickets</h1>
      {isLoading ? (
        <div className="mt-8 space-y-4" aria-busy="true">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-36" />)}
        </div>
      ) : (
        <>
          <Stubs title="Coming up" bookings={upcoming} />
          <Stubs title="Past and cancelled" bookings={past} />
        </>
      )}
    </div>
  );
}

function Stubs({ title, bookings }: { title: string; bookings: Booking[] }) {
  if (!bookings.length) return null;
  return (
    <section aria-label={title} className="mt-9">
      <h2 className="font-display mb-3 text-3xl">{title}</h2>
      <ul className="space-y-3">
        {bookings.map((b) => (
          <li key={b.id}>
            <Stub booking={b} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Stub({ booking: b }: { booking: Booking }) {
  const day = new Date(b.showtime.showDate);
  const part = (options: Intl.DateTimeFormatOptions) => day.toLocaleDateString("en-IN", { ...options, timeZone: "UTC" });
  return (
    <Link
      href={`/bookings/${b.id}`}
      className="group flex text-card-ink transition-transform duration-150 hover:translate-x-1.5"
      style={{ "--stock": isVoid(b.status) ? "#e3e6e0" : ticketStock(b.seats) } as CSSProperties}
    >
      <div className="flex w-20 shrink-0 flex-col items-center justify-center rounded-l-lg bg-(--stock) py-3 text-center sm:w-28">
        <span className="text-[15px] font-semibold">{part({ weekday: "short" })}</span>
        <span className="font-display text-5xl !font-black">{day.getUTCDate()}</span>
        <span className="text-[15px] font-semibold">{part({ month: "short" })}</span>
      </div>
      <div className="punched w-3.5 shrink-0 bg-(--stock)" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-x-6 gap-y-2 rounded-r-lg bg-(--stock) py-4 pl-3 pr-4 sm:flex-row sm:items-center sm:pr-6">
        <div className="min-w-0">
          <p className="lettering line-clamp-2 text-[28px] !font-black underline-offset-4 group-hover:underline sm:text-4xl">{b.movieTitle}</p>
          <p className="mt-1.5">
            {showClock(b.showtime.showTime)}, {shortTheater(b.showtime.screen.theater.name)}, {b.showtime.screen.name.split("—")[0]!.trim()}
          </p>
          <p className="text-[15px]">
            {b.seats.length === 1 ? "Seat" : "Seats"} {seatOrder(b.seats).map((s) => s.id).join(", ")}
          </p>
        </div>
        <div className="flex shrink-0 items-baseline justify-between gap-3 sm:block sm:text-right">
          <p className="font-display text-3xl">₹{formatRupees(b.totalAmount)}</p>
          <p className={`font-semibold ${b.status === "PENDING" ? "bg-card-ink px-2 py-0.5 text-white" : ""}`}>{STUB_STATUS[b.status] ?? b.status}</p>
        </div>
      </div>
    </Link>
  );
}
