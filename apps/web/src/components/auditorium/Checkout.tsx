import { X } from "lucide-react";
import { formatRupees, tierStock } from "@/lib/constants";
import { Button } from "@/components/ui";
import { describeView, type Seat, type SeatPlace, type SeatRow } from "./seating";
import { SeatView } from "./SeatView";

interface CheckoutProps {
  rows: SeatRow[];
  still: string | null;
  /** The seat the preview looks from. */
  place: SeatPlace;
  selection: Seat[];
  holdSecondsLeft: number | null;
  isBooking: boolean;
  onPay: () => void;
  onRemove: (seat: Seat) => void;
}

const minutes = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const total = (selection: Seat[]) => selection.reduce((sum, s) => sum + s.price, 0);
const payLabel = (selection: Seat[]) => (selection.length ? `Pay ₹${formatRupees(total(selection))}` : "Choose your seats");

/** Beside the map on a wide screen: the view, the seats picked, and the way to pay. */
export function CheckoutPanel({ rows, still, place, selection, holdSecondsLeft, isBooking, onPay, onRemove }: CheckoutProps) {
  return (
    <aside className="hidden w-[340px] lg:sticky lg:top-20 lg:block lg:self-start" aria-label="Your seats">
      <SeatView rows={rows} place={place} still={still} />
      <div className="mt-2.5 min-h-[4.75rem]">
        <p className="font-display text-2xl">The view from {place.seat.id}</p>
        <p className="mt-1 text-[15px] leading-snug text-ink-soft">{describeView(place)}</p>
      </div>

      <div className="mt-3 rounded-card bg-card p-5 text-card-ink [--action-hover:#84172e] [--action-ink:#fff] [--action:#6a1023]">
        {selection.length === 0 ? (
          <p>Pick up to ten seats on the map. You then have five minutes to press Pay.</p>
        ) : (
          <>
            <ul className="grid grid-cols-2 gap-2">
              {selection.map((seat) => (
                <li key={seat.id}>
                  <button
                    onClick={() => onRemove(seat)}
                    aria-label={`Remove seat ${seat.id}, ₹${formatRupees(seat.price)}`}
                    className="flex min-h-11 w-full items-center gap-2 rounded-[2px] pl-2.5 pr-2 text-[15px] hover:underline"
                    style={{ background: tierStock(seat.tier) }}
                  >
                    <span className="font-display text-xl">{seat.id}</span>
                    <span className="flex-1 text-left">₹{formatRupees(seat.price)}</span>
                    <X className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-baseline justify-between">
              <span>{selection.length} {selection.length === 1 ? "ticket" : "tickets"}</span>
              <span className="font-display text-4xl !font-black">₹{formatRupees(total(selection))}</span>
            </div>
          </>
        )}
        {holdSecondsLeft !== null && <HoldTimer seconds={holdSecondsLeft} />}
        <Button size="lg" className="mt-4 w-full" onClick={onPay} isLoading={isBooking} disabled={!selection.length}>
          {payLabel(selection)}
        </Button>
        <p className="mt-2.5 text-center text-sm text-card-soft">Razorpay test mode. No real money moves.</p>
      </div>
    </aside>
  );
}

/** The same on a phone or tablet, kept in reach along the bottom edge. */
export function CheckoutBar({ rows, still, place, selection, holdSecondsLeft, isBooking, onPay }: CheckoutProps) {
  return (
    <div className="sticky bottom-0 z-40 -mx-4 border-t-2 border-ink bg-ground-deep px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:-mx-6 sm:px-6 lg:hidden">
      <div className="flex gap-3.5">
        <div className="shrink-0">
          <SeatView rows={rows} place={place} still={still} width={150} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-display truncate text-2xl">
            {selection.length ? selection.map((s) => s.id).join(", ") : `The view from ${place.seat.id}`}
          </p>
          {holdSecondsLeft === null ? (
            <p className="mt-1 text-[15px] leading-tight text-ink-soft">{selection.length ? "" : "Tap a seat to see the screen from there."}</p>
          ) : (
            <p className="mt-1 text-[15px]">
              Time left to pay: <span className="font-semibold">{minutes(holdSecondsLeft)}</span>
            </p>
          )}
          {selection.length > 0 && <p className="text-[15px] text-ink-soft">View from {place.seat.id}</p>}
        </div>
      </div>
      <Button size="lg" className="mt-3 w-full" onClick={onPay} isLoading={isBooking} disabled={!selection.length}>
        {payLabel(selection)}
      </Button>
    </div>
  );
}

function HoldTimer({ seconds }: { seconds: number }) {
  const urgent = seconds < 60;
  const wholeMinutes = Math.ceil(seconds / 60);

  return (
    <div className="mt-4">
      <div className="flex items-baseline justify-between">
        <span>Time left to pay</span>
        <span className={`font-display text-2xl ${urgent ? "text-alert" : ""}`}>{minutes(seconds)}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden bg-card-line" aria-hidden="true">
        <div
          className={`h-full origin-left transition-transform duration-1000 ease-linear ${urgent ? "bg-alert" : "bg-card-ink"}`}
          style={{ transform: `scaleX(${seconds / 300})` }}
        />
      </div>
      {/* Changes, and so is read out, once a minute rather than once a second */}
      <p className="sr-only" aria-live="polite">
        About {wholeMinutes} {wholeMinutes === 1 ? "minute" : "minutes"} left to pay for your seats.
      </p>
    </div>
  );
}
