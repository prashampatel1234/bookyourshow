"use client";

import { useEffect, useMemo, useState } from "react";
import { byTime, clock, fetchShowtimes, istMinutesNow, minutesOf } from "@/lib/showtimes";
import { istDate, type Movie, type ShowtimeListItem } from "@/lib/types";
import { BoardNotice } from "@/components/foyer/BoardNotice";
import { Button, Skeleton } from "@/components/ui";
import { FilmsAtTime, type FilmAtTime } from "./FilmsAtTime";
import { TimeRail } from "./TimeRail";

const DAYS = ["Today", "Tomorrow"] as const;
const EVENING = 19 * 60;
// "Around then": you might just catch one that has started, or wait a little
const EARLIER = 20;
const LATER = 75;

/** What you can catch at a given hour, today or tomorrow, with links to the seat map. */
export function Tonight({ city, movies }: { city: string; movies: Movie[] }) {
  const [days, setDays] = useState<ShowtimeListItem[][] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [day, setDay] = useState(0);
  const [chosen, setChosen] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all(
      DAYS.map((_, i) => fetchShowtimes({ city, date: istDate(i) })),
    )
      .then((days) => {
        if (cancelled) return;
        const lists = days.map((shows) => shows.sort(byTime));
        setDays(lists);
        setDay(lists[0]!.length ? 0 : 1); // late at night, today may be over
        setFailed(false);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [city, attempt]);

  const shows = useMemo(() => days?.[day] ?? [], [days, day]);
  const counts = useMemo(() => {
    const m = new Map<number, number>();
    shows.forEach((s) => m.set(minutesOf(s.showTime), (m.get(minutesOf(s.showTime)) ?? 0) + 1));
    return m;
  }, [shows]);

  if (failed) {
    return (
      <BoardNotice lines={["Back in", "fi*ve mi*ns"]} title="We couldn't load today's shows">
        <p>We couldn&apos;t load the shows. The server may be starting up, so give it a moment.</p>
        <Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
      </BoardNotice>
    );
  }

  const times = [...counts.keys()];
  const first = times[0] ?? 9 * 60;
  const last = times[times.length - 1] ?? 22 * 60;
  const from = Math.floor((day === 0 && days ? Math.min(first, istMinutesNow()) : first) / 60) * 60;
  const to = Math.ceil((last + 45) / 60) * 60;
  // Until you move it, the marker sits on the first show of the evening
  const value = Math.min(to, Math.max(from, chosen ?? times.find((t) => t >= EVENING) ?? last));

  const around = times.filter((t) => t >= value - EARLIER && t <= value + LATER);
  const next = times.find((t) => t > value);
  const picked = around.length ? around : [next ?? last];
  const films = groupByFilm(shows.filter((s) => picked.includes(minutesOf(s.showTime))), movies);
  const filmCount = `${films.length} ${films.length === 1 ? "film" : "films"}`;

  const summary = around.length
    ? `${filmCount} ${films.length === 1 ? "starts" : "start"} around ${clock(value)}.`
    : next
      ? `Nothing starts around ${clock(value)}. Next up, at ${clock(next)}: ${filmCount}.`
      : `Nothing starts after ${clock(value)}. The last shows are at ${clock(last)}.`;

  return (
    <section aria-labelledby="tonight-title" className="mx-auto max-w-7xl px-4 pt-7 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <h1 id="tonight-title" className="font-display text-[clamp(2.6rem,5vw,3.9rem)] !font-black">
          What can you catch {partOfDay(value, day)}?
        </h1>
        <div className="flex" role="group" aria-label="Day">
          {DAYS.map((label, i) => (
            <button
              key={label}
              onClick={() => {
                setDay(i);
                setChosen(null);
              }}
              aria-pressed={day === i}
              disabled={!!days && !days[i]!.length}
              className={`font-display min-h-11 border-2 border-ink px-4 text-xl first:rounded-l-card first:border-r-0 last:rounded-r-card disabled:cursor-not-allowed disabled:opacity-50 ${
                day === i ? "bg-ink text-ground" : "hover:bg-ground-deep"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5">
        {days && !shows.length ? (
          <p className="letterboard lettering px-6 py-12 text-center text-4xl">No more shows today or tomorrow</p>
        ) : days ? (
          <TimeRail counts={counts} picked={picked} value={value} onChange={setChosen} from={from} to={to} valueText={`${clock(value)}. ${summary}`} />
        ) : (
          <div className="letterboard h-[172px]" />
        )}
      </div>

      {days ? (
        shows.length > 0 && <FilmsAtTime key={`${day}-${picked.join()}-${movies.length}`} films={films} summary={summary} />
      ) : (
        <div className="mt-5 flex gap-5 overflow-hidden" aria-busy="true">
          {Array.from({ length: 7 }, (_, i) => <Skeleton key={i} className="mt-9 h-[270px] w-[180px] shrink-0" />)}
        </div>
      )}
    </section>
  );
}

function partOfDay(minutes: number, day: number): string {
  if (day === 1) return minutes < 720 ? "tomorrow morning" : minutes < 1020 ? "tomorrow afternoon" : "tomorrow night";
  return minutes < 720 ? "this morning" : minutes < 1020 ? "this afternoon" : "tonight";
}

/** One entry per film, in the order the catalogue ranks them. */
function groupByFilm(shows: ShowtimeListItem[], movies: Movie[]): FilmAtTime[] {
  const films = new Map<number, FilmAtTime>();
  for (const show of shows) {
    const film = films.get(show.movieTmdbId);
    if (film) film.shows.push(show);
    else {
      films.set(show.movieTmdbId, {
        title: show.movieTitle,
        movie: movies.find((m) => m.tmdbId === show.movieTmdbId),
        shows: [show],
      });
    }
  }
  const rank = (f: FilmAtTime) => (f.movie ? movies.indexOf(f.movie) : movies.length);
  return [...films.values()].sort((a, b) => rank(a) - rank(b));
}
