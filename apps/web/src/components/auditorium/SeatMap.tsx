"use client";

import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { formatRupees, tierStock } from "@/lib/constants";
import { seatLift, seatOffset, seatTurn, type Seat, type SeatRow } from "./seating";

interface SeatMapProps {
  rows: SeatRow[];
  selected: Set<string>;
  still: string | null;
  onToggle: (seat: Seat) => void;
  /** The seat being pointed at or focused, or null when leaving the map. */
  onLookFrom: (id: string | null) => void;
}

/**
 * The auditorium from above, screen at the top, rows bent towards it.
 * The map is one tab stop: arrow keys move between free seats, Enter or Space picks.
 */
export function SeatMap({ rows, selected, still, onToggle, onLookFrom }: SeatMapProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const [visited, setVisited] = useState<string | null>(null);

  // On a narrow screen, start in the middle of the row
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, []);

  const free = useMemo(() => rows.flatMap((r) => r.seats).filter((s) => s.status === "available"), [rows]);
  const tabStop = free.some((s) => s.id === visited) ? visited : free[0]?.id;

  function onKeyDown(e: KeyboardEvent, rowIndex: number, offset: number) {
    const row = rows[rowIndex]!.seats;
    const here = row.findIndex((s) => seatOffset(row.indexOf(s), row.length) === offset);
    let target: Seat | undefined;
    if (e.key === "ArrowRight") target = row.slice(here + 1).find(isFree);
    else if (e.key === "ArrowLeft") target = row.slice(0, here).findLast(isFree);
    else if (e.key === "Home") target = row.find(isFree);
    else if (e.key === "End") target = row.findLast(isFree);
    else if (e.key === "ArrowDown") target = nearest(rows.slice(rowIndex + 1), offset);
    else if (e.key === "ArrowUp") target = nearest(rows.slice(0, rowIndex).reverse(), offset);
    else return;
    e.preventDefault();
    if (target) buttons.current.get(target.id)?.focus();
  }

  return (
    <div ref={scroller} className="no-scrollbar overflow-x-auto overscroll-x-contain" role="group" aria-label="Seat map">
      <div className="mx-auto w-max px-4 pb-2 [--pitch:44px] sm:px-6 lg:[--pitch:40px]" onPointerLeave={() => onLookFrom(null)}>
        <Screen still={still} />

        {rows.map((row, rowIndex) => (
          <div key={row.row}>
            {row.tier !== rows[rowIndex - 1]?.tier && (
              <p className={`flex items-center justify-center gap-2.5 pb-1 text-[15px] ${rowIndex ? "pt-3" : "pt-5"}`}>
                <span className="h-3.5 w-3.5 rounded-[2px]" style={{ background: tierStock(row.tier) }} />
                <span className="font-semibold">{row.tier}</span>
                <span>₹{formatRupees(row.seats[0]?.price ?? 0)}</span>
              </p>
            )}
            <div className="flex justify-center">
              {row.seats.map((seat, i) => {
                const offset = seatOffset(i, row.seats.length);
                const gap = i > 0 ? offset - seatOffset(i - 1, row.seats.length) - 1 : 0;
                return (
                  <button
                    key={seat.id}
                    ref={(el) => {
                      if (el) buttons.current.set(seat.id, el);
                      else buttons.current.delete(seat.id);
                    }}
                    onClick={() => onToggle(seat)}
                    onPointerEnter={() => onLookFrom(seat.id)}
                    onFocus={() => {
                      setVisited(seat.id);
                      onLookFrom(seat.id);
                    }}
                    onKeyDown={(e) => onKeyDown(e, rowIndex, offset)}
                    tabIndex={seat.id === tabStop ? 0 : -1}
                    disabled={seat.status !== "available"}
                    aria-pressed={selected.has(seat.id)}
                    aria-label={`Seat ${seat.id}, ${seat.tier}, ₹${formatRupees(seat.price)}${seat.status !== "available" ? `, ${seat.status}` : ""}`}
                    title={`${seat.id} — ₹${formatRupees(seat.price)} (${seat.tier})`}
                    className="group h-(--pitch) w-(--pitch) shrink-0 p-[3px] outline-none disabled:cursor-not-allowed"
                    style={{
                      marginLeft: gap > 0.01 ? `calc(var(--pitch) * ${gap})` : undefined,
                      transform: `translateY(calc(var(--pitch) * ${-seatLift(offset)})) rotate(${seatTurn(offset)}deg)`,
                    }}
                  >
                    <SeatShape seat={seat} selected={selected.has(seat.id)} />
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const isFree = (s: Seat) => s.status === "available";

/** The free seat closest to straight ahead, in the first row that has one. */
function nearest(rows: SeatRow[], offset: number): Seat | undefined {
  for (const { seats } of rows) {
    const free = seats.filter(isFree);
    if (free.length) {
      const away = (s: Seat) => Math.abs(seatOffset(seats.indexOf(s), seats.length) - offset);
      return free.reduce((a, b) => (away(b) < away(a) ? b : a));
    }
  }
}

const SHAPE =
  "font-display flex h-full w-full items-center justify-center rounded-[5px] border-b-[5px] text-[15px] !font-bold leading-none transition-transform duration-100 group-focus-visible:outline-3 group-focus-visible:outline-offset-1 group-focus-visible:outline-white";

/** A seat from above: cushion, with the backrest along the bottom edge. */
export function SeatShape({ seat, selected }: { seat: Pick<Seat, "id" | "tier" | "status">; selected: boolean }) {
  if (seat.status === "booked") return <span className={`${SHAPE} border-[#4a2029] bg-[#34141c]`} />;
  if (seat.status === "held") {
    return (
      <span
        className={`${SHAPE} border-[#8a5e67]`}
        style={{ background: "repeating-linear-gradient(135deg, #8a5e67 0 3px, #34141c 3px 8px)" }}
      />
    );
  }
  if (selected) {
    return <span className={`${SHAPE} scale-110 border-action bg-white text-[17px] text-card-ink outline-2 outline-action`}>{seat.id}</span>;
  }
  return (
    <span
      className={`${SHAPE} border-black/35 bg-(--stock) text-card-ink group-hover:scale-110`}
      style={{ "--stock": tierStock(seat.tier) } as CSSProperties}
    >
      {seat.id}
    </span>
  );
}

function Screen({ still }: { still: string | null }) {
  return (
    <div className="sticky left-0 mx-auto w-[min(31rem,calc(100vw-4rem))]">
      <div className="[perspective:420px]">
        <div
          className="aspect-[3.3] origin-top border-4 border-white bg-[#f3e9dc] bg-cover bg-center [transform:rotateX(-24deg)]"
          style={still ? { backgroundImage: `url("${still}")` } : undefined}
        />
      </div>
      <p className="-mt-2 text-center text-[15px] text-ink-soft">Screen this way</p>
    </div>
  );
}
