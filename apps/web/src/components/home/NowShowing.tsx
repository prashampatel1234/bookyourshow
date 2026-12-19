"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { TMDB_IMAGE } from "@/lib/constants";
import { filmFacts, type Movie } from "@/lib/types";
import { usePosterHue } from "@/lib/usePosterHue";
import { MovieCard, MovieCardSkeleton } from "@/components/movie/MovieCard";
import { Button, ChoiceRow, buttonClass } from "@/components/ui";

const ANY = "all";

/** This week's films: the first on a showcard in its own colours, the rest as posters. */
export function NowShowing({ movies, isLoading, failed, onRetry }: {
  movies: Movie[];
  isLoading: boolean;
  failed: boolean;
  onRetry: () => void;
}) {
  const [genre, setGenre] = useState(ANY);
  const [language, setLanguage] = useState(ANY);

  const genres = useMemo(() => choices(movies.flatMap((m) => m.genres), 7, "Every genre"), [movies]);
  const languages = useMemo(() => choices(movies.map((m) => m.language), 5, "Every language"), [movies]);
  const shown = movies.filter((m) => (genre === ANY || m.genres.includes(genre)) && (language === ANY || m.language === language));
  const [lead, ...rest] = shown;

  return (
    <section aria-labelledby="now-title" className="mx-auto max-w-7xl px-4 pt-16 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <h2 id="now-title" className="font-display text-5xl !font-black sm:text-6xl">Now showing</h2>
        <Link href="/movies" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
          Search every film we list
        </Link>
      </div>

      {movies.length > 0 && (
        <div className="mt-4 space-y-1 border-y-2 border-ink py-2">
          <ChoiceRow label="Genre" hideLabel options={genres} value={genre} onChange={setGenre} />
          {languages.length > 2 && <ChoiceRow label="Language" hideLabel options={languages} value={language} onChange={setLanguage} />}
        </div>
      )}

      {failed ? (
        <div className="mt-6 border-2 border-ink px-6 py-12 text-center">
          <p className="mb-5 text-lg">We couldn&apos;t load the films. The server may be starting up, so give it a moment.</p>
          <Button onClick={onRetry}>Try again</Button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-5">
          {isLoading ? (
            Array.from({ length: 10 }, (_, i) => <MovieCardSkeleton key={i} />)
          ) : (
            <>
              {lead && <Showcard movie={lead} />}
              {rest.map((m) => <MovieCard key={m._id} movie={m} />)}
            </>
          )}
        </div>
      )}

      {!isLoading && !failed && !shown.length && (
        <p className="py-14 text-center text-lg">
          {movies.length ? "No film this week matches both. Try another genre or language." : "No films are showing this week."}
        </p>
      )}
    </section>
  );
}

function Showcard({ movie }: { movie: Movie }) {
  const colour = usePosterHue(movie.poster);
  return (
    <article
      style={colour}
      className="film-card col-span-2 row-span-2 flex flex-col border-4 border-white sm:col-span-3 lg:col-span-2"
    >
      <div className="relative min-h-56 flex-1 bg-ground-deep">
        <Image src={TMDB_IMAGE.backdrop(movie.backdrop)} alt="" fill sizes="(max-width: 1024px) 100vw, 500px" className="object-cover" />
      </div>
      <div className="p-5 sm:p-6">
        <h3 className="lettering text-[clamp(2.75rem,5vw,4.25rem)] !font-black">{movie.title}</h3>
        <p className="mt-3 font-semibold">{filmFacts(movie)}</p>
        <p className="mt-2 line-clamp-4">{movie.description}</p>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
          <Link href={`/movies/${movie.slug}/showtimes`} className={buttonClass({ size: "lg" })}>Choose a show</Link>
          <Link href={`/movies/${movie.slug}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
            About the film
          </Link>
        </div>
      </div>
    </article>
  );
}

/** The most common values, after a choice that matches everything. */
function choices(values: string[], count: number, anyLabel: string) {
  const counts = new Map<string, number>();
  values.filter(Boolean).forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, count);
  return [{ id: ANY, label: anyLabel }, ...top.map(([v]) => ({ id: v, label: v }))];
}
