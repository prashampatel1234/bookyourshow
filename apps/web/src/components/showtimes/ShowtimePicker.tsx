"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { formatRupees } from "@/lib/constants";
import { byTime, fetchShowtimes, minutesOf, showClock } from "@/lib/showtimes";
import { fromPrice, istDate, screenFormat, type ShowtimeListItem } from "@/lib/types";
import { Button, ChoiceRow, Skeleton } from "@/components/ui";

const DAYS = 7;
type Slot = "all" | "morning" | "afternoon" | "evening" | "night";
const SLOTS: { id: Slot; label: string; from: number; to: number }[] = [
  { id: "all", label: "Any time", from: 0, to: 24 * 60 },
  { id: "morning", label: "Morning", from: 0, to: 12 * 60 },
  { id: "afternoon", label: "Afternoon", from: 12 * 60, to: 17 * 60 },
  { id: "evening", label: "Evening", from: 17 * 60, to: 21 * 60 },
  { id: "night", label: "Late night", from: 21 * 60, to: 24 * 60 },
];

/** A week of dates, format and time filters, then each theatre's shows as ticket stubs. */
export function ShowtimePicker({ tmdbId, city, movieTitle }: { tmdbId: number; city: string; movieTitle: string }) {
  const [shows, setShows] = useState<ShowtimeListItem[] | null>(null);
  const [date, setDate] = useState(istDate(0));
  const [format, setFormat] = useState<string>("all");
  const [slot, setSlot] = useState<Slot>("all");
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const all = await fetchShowtimes({ movieTmdbId: tmdbId, city });
      if (cancelled) return;
      setShows(all);
      // Start on the first day that still has shows (today may be over)
      const firstDay = all.map((s) => s.showDate.slice(0, 10)).sort()[0];
      if (firstDay) setDate(firstDay);
    }
    load().catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [tmdbId, city, attempt]);

  const days = useMemo(() => Array.from({ length: DAYS }, (_, i) => istDate(i)), []);
  const countByDay = useMemo(() => {
    const m = new Map<string, number>();
    shows?.forEach((s) => m.set(s.showDate.slice(0, 10), (m.get(s.showDate.slice(0, 10)) ?? 0) + 1));
    return m;
  }, [shows]);

  const dayShows = (shows ?? []).filter((s) => s.showDate.startsWith(date));
  const formats = ["all", ...new Set(dayShows.map((s) => screenFormat(s.screen.name)))];
  const range = SLOTS.find((s) => s.id === slot)!;
  const visible = dayShows
    .filter((s) => format === "all" || screenFormat(s.screen.name) === format)
    .filter((s) => minutesOf(s.showTime) >= range.from && minutesOf(s.showTime) < range.to)
    .sort(byTime);

  const theaters = new Map<string, { theater: ShowtimeListItem["screen"]["theater"]; shows: ShowtimeListItem[] }>();
  visible.forEach((s) => {
    const entry = theaters.get(s.screen.theater.id) ?? { theater: s.screen.theater, shows: [] };
    entry.shows.push(s);
    theaters.set(s.screen.theater.id, entry);
  });

  if (failed) {
    return (
      <div className="border-2 border-ink px-6 py-12 text-center">
        <p className="mb-5 text-lg">We couldn&apos;t load the shows. The server may be starting up, so give it a moment.</p>
        <Button onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>Try again</Button>
      </div>
    );
  }

  return (
    <div>
      <div className="no-scrollbar -mx-4 flex overflow-x-auto px-4 py-1 sm:mx-0 sm:px-1" role="tablist" aria-label="Choose a date">
        {days.map((d, i) => {
          const count = countByDay.get(d) ?? 0;
          const dt = new Date(`${d}T00:00:00Z`);
          const active = d === date;
          return (
            <button
              key={d}
              role="tab"
              aria-selected={active}
              disabled={shows !== null && !count}
              onClick={() => setDate(d)}
              className={`-ml-0.5 flex w-[84px] shrink-0 flex-col items-center border-2 border-ink pb-2.5 pt-1.5 first:ml-0 disabled:cursor-not-allowed disabled:opacity-45 ${
                active ? "bg-ticket text-card-ink" : "bg-white text-card-ink hover:bg-ground"
              }`}
            >
              <span className="text-[15px] font-semibold">
                {i === 0 ? "Today" : i === 1 ? "Tomorrow" : dt.toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" })}
              </span>
              <span className="font-display text-[42px] !font-black">{dt.getUTCDate()}</span>
              <span className="text-[15px]">{dt.toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" })}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-col gap-x-10 lg:flex-row">
        <ChoiceRow label="Format" value={format} onChange={setFormat} options={formats.map((f) => ({ id: f, label: f === "all" ? "Any" : f }))} />
        <ChoiceRow label="Time" value={slot} onChange={(v) => setSlot(v as Slot)} options={SLOTS} />
      </div>

      <div className="mt-4 border-t-2 border-ink">
        {shows === null ? (
          Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="grid gap-4 border-b border-line py-6 md:grid-cols-[280px_1fr]" aria-busy="true">
              <Skeleton className="h-6 w-52" />
              <div className="flex gap-3">
                {Array.from({ length: 3 }, (_, j) => <Skeleton key={j} className="h-[72px] w-36" />)}
              </div>
            </div>
          ))
        ) : theaters.size === 0 ? (
          <div className="border-b-2 border-ink py-12 text-center text-lg">
            <p>
              No {format !== "all" ? `${format} ` : ""}shows {slot !== "all" ? `in the ${range.label.toLowerCase()} ` : ""}on this day.
            </p>
            {(format !== "all" || slot !== "all") && (
              <button
                onClick={() => { setFormat("all"); setSlot("all"); }}
                className="min-h-11 font-semibold underline underline-offset-4"
              >
                Show every time and format
              </button>
            )}
          </div>
        ) : (
          [...theaters.values()].map(({ theater, shows }) => (
            <div key={theater.id} className="grid gap-x-8 gap-y-3 border-b border-line py-6 last:border-b-2 last:border-ink md:grid-cols-[280px_1fr]">
              <div>
                <h3 className="font-display text-[26px]">{theater.name}</h3>
                {theater.address && <p className="mt-1.5 text-[15px] leading-snug text-ink-soft">{theater.address}</p>}
              </div>
              <div className="grid grid-cols-2 content-start gap-3 sm:flex sm:flex-wrap">
                {shows.map((s) => (
                  <Link
                    key={s.id}
                    href={`/book/${s.id}`}
                    aria-label={`${movieTitle}, ${showClock(s.showTime)}, ${screenFormat(s.screen.name)}, from ₹${formatRupees(fromPrice(s))}`}
                    className="torn-x bg-card sm:min-w-[148px] px-4 py-2 text-card-ink transition-colors duration-150 hover:bg-ticket focus-visible:bg-ticket"
                  >
                    <span className="font-display block text-[30px] !font-black">{showClock(s.showTime)}</span>
                    <span className="mt-0.5 flex justify-between gap-3 text-[15px]">
                      <span>{screenFormat(s.screen.name)}</span>
                      <span className="font-semibold">from ₹{formatRupees(fromPrice(s))}</span>
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
