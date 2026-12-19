"use client";

import { useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { TMDB_IMAGE, formatRupees } from "@/lib/constants";
import { clock, minutesOf, shortTheater, showClock } from "@/lib/showtimes";
import { fromPrice, screenFormat, type Movie, type ShowtimeListItem } from "@/lib/types";

export interface FilmAtTime {
  title: string;
  movie: Movie | undefined;
  shows: ShowtimeListItem[];
}

const MAX_STUBS = 3;

/** The films at the marked time: poster, when it lets out, and a stub per show. */
export function FilmsAtTime({ films, summary }: { films: FilmAtTime[]; summary: string }) {
  const row = useRef<HTMLUListElement>(null);
  const scroll = (dir: 1 | -1) => row.current?.scrollBy({ left: dir * 600 });

  return (
    <div className="mt-3">
      <div className="flex min-h-11 items-center justify-between gap-4">
        <p className="text-lg" aria-live="polite">{summary}</p>
        <div className="hidden shrink-0 sm:flex">
          <button onClick={() => scroll(-1)} aria-label="Earlier in the row" className="flex h-11 w-11 items-center justify-center hover:bg-ground-deep">
            <ChevronLeft className="h-7 w-7" />
          </button>
          <button onClick={() => scroll(1)} aria-label="Further along the row" className="flex h-11 w-11 items-center justify-center hover:bg-ground-deep">
            <ChevronRight className="h-7 w-7" />
          </button>
        </div>
      </div>

      <motion.ul
        ref={row}
        initial={{ opacity: 0, x: 24 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
        className="no-scrollbar -mx-4 mt-2 flex snap-x scroll-smooth scroll-px-4 gap-5 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:-mx-8 lg:scroll-px-8 lg:px-8"
      >
        {films.map((film) => (
          <li key={film.shows[0]!.movieTmdbId} className="w-[172px] shrink-0 snap-start">
            <Film film={film} />
          </li>
        ))}
      </motion.ul>
    </div>
  );
}

function Film({ film: { title, movie, shows } }: { film: FilmAtTime }) {
  const start = minutesOf(shows[0]!.showTime);
  const poster = (
    <span className="relative block aspect-[2/3] border-4 border-white bg-ground-deep">
      <Image src={TMDB_IMAGE.posterSmall(movie?.poster)} alt="" fill sizes="180px" className="object-cover" />
    </span>
  );
  return (
    <>
      {movie ? (
        <Link href={`/movies/${movie.slug}`} className="group block" aria-label={`${title}: about this film`}>
          {poster}
          <span className="mt-2 block truncate font-semibold underline-offset-4 group-hover:underline">{title}</span>
        </Link>
      ) : (
        <>
          {poster}
          <p className="mt-2 truncate font-semibold">{title}</p>
        </>
      )}
      <p className="text-[15px] text-ink-soft">{movie?.duration ? `Out by about ${clock(start + movie.duration)}` : "Running time not listed"}</p>

      <ul className="mt-2 space-y-1.5">
        {shows.slice(0, MAX_STUBS).map((s) => (
          <li key={s.id}>
            <Link
              href={`/book/${s.id}`}
              aria-label={`Choose seats: ${title}, ${showClock(s.showTime)}, ${s.screen.theater.name}, ${screenFormat(s.screen.name)}, from ₹${formatRupees(fromPrice(s))}`}
              className="torn-x block bg-card px-3.5 py-1.5 text-card-ink transition-colors duration-150 hover:bg-ticket focus-visible:bg-ticket"
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className="font-display text-2xl">{showClock(s.showTime)}</span>
                <span className="truncate text-sm font-semibold">{screenFormat(s.screen.name)}</span>
              </span>
              <span className="block truncate text-sm">{shortTheater(s.screen.theater.name)}</span>
              <span className="block text-sm text-card-soft">from ₹{formatRupees(fromPrice(s))}</span>
            </Link>
          </li>
        ))}
      </ul>
      {shows.length > MAX_STUBS && movie && (
        <Link href={`/movies/${movie.slug}/showtimes`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
          {shows.length - MAX_STUBS} more
        </Link>
      )}
    </>
  );
}
