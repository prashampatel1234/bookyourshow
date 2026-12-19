import type { CSSProperties } from "react";
import { formatRupees, ticketStock } from "@/lib/constants";
import { showClock, showDay } from "@/lib/showtimes";
import { TicketQr } from "./TicketQr";
import { STATUS_LABEL, isVoid, seatOrder, type BookingDetail } from "./types";

const NUMBER_WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/**
 * The ticket itself: body, a row of punched holes, and the stub the usher keeps.
 * Printed on the paper colour of its dearest seat. Prints on its own (see globals.css).
 */
export function PrintedTicket({ booking }: { booking: BookingDetail }) {
  const { showtime } = booking;
  const { theater } = showtime.screen;
  const seats = seatOrder(booking.seats);
  const dead = isVoid(booking.status);
  const total = `₹${formatRupees(booking.totalAmount)}`;

  return (
    <article
      aria-label={`Ticket ${booking.id}`}
      className="print-ticket relative flex flex-col text-card-ink md:flex-row"
      style={{ "--stock": dead ? "#e3e6e0" : ticketStock(seats) } as CSSProperties}
    >
      <div className="min-w-0 flex-1 rounded-t-[10px] bg-(--stock) p-5 sm:p-8 md:rounded-l-[10px] md:rounded-tr-none">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 border-b-2 border-card-ink pb-2">
          <p className="font-semibold">{theater.name}</p>
          <p className="font-semibold">{STATUS_LABEL[booking.status] ?? booking.status}</p>
        </div>

        <h1 className="lettering mt-5 text-[clamp(2.75rem,7vw,5rem)] !font-black [overflow-wrap:anywhere]">{booking.movieTitle}</h1>

        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-[auto_auto_1fr]">
          <Detail label="Date">{showDay(showtime.showDate)}</Detail>
          <Detail label="Time">{showClock(showtime.showTime)}</Detail>
          <Detail label="Screen" className="col-span-2 sm:col-span-1">{showtime.screen.name}</Detail>
        </dl>

        <ul className="mt-6 flex flex-wrap gap-2.5" aria-label="Seats">
          {seats.map((s) => (
            <li key={s.id} className="border-2 border-card-ink px-3 pb-1.5 pt-1">
              <span className="font-display block text-[40px] !font-black">{s.id}</span>
              <span className="text-sm">{s.tier}, ₹{formatRupees(s.price)}</span>
            </li>
          ))}
        </ul>

        <div className="mt-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-t-2 border-card-ink pt-3 text-[15px] sm:flex-nowrap">
          <div>
            {theater.address && <p>{theater.address}</p>}
            <p>
              Booked {new Date(booking.bookedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
            </p>
            {dead && booking.cancellationReason && <p>Reason: {booking.cancellationReason}</p>}
          </div>
          <p className="shrink-0 text-base">
            {booking.status === "CONFIRMED" ? "Paid" : booking.status === "PENDING" ? "To pay" : "Total"}{" "}
            <span className="font-display ml-1 text-4xl !font-black">{total}</span>
          </p>
        </div>
      </div>

      <div className="punched h-3.5 shrink-0 bg-(--stock) md:h-auto md:w-3.5" aria-hidden="true" />

      <div className="flex shrink-0 items-center gap-5 rounded-b-[10px] bg-(--stock) p-5 md:w-[218px] md:flex-col md:justify-center md:rounded-bl-none md:rounded-r-[10px] md:px-4 md:text-center">
        <div className="relative shrink-0">
          <div className={dead ? "opacity-30" : ""}>
            <TicketQr value={booking.id} />
          </div>
          {dead && (
            <span
              aria-hidden="true"
              className="lettering absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-12 border-[5px] border-alert px-3 py-1 text-5xl !font-black text-alert"
            >
              Void
            </span>
          )}
        </div>
        <div>
          <p className="lettering text-[34px] !font-black">Admit {NUMBER_WORDS[seats.length] ?? seats.length}</p>
          <p className="mt-2 font-semibold text-velvet">{booking.id}</p>
          <p className="mt-1 text-[15px]">
            {booking.status === "CONFIRMED" ? "Show this at the door" : booking.status === "PENDING" ? "Not valid until paid" : "Not valid for entry"}
          </p>
        </div>
      </div>
    </article>
  );
}

function Detail({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <dt className="text-[15px]">{label}</dt>
      <dd className="font-display mt-0.5 text-[30px] print:text-2xl">{children}</dd>
    </div>
  );
}
