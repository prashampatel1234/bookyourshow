"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { api, ApiError } from "@/lib/api";
import { TMDB_IMAGE } from "@/lib/constants";
import { filmFacts } from "@/lib/types";
import { usePosterHue } from "@/lib/usePosterHue";
import { useCityStore } from "@/stores/city.store";
import { BoardNotice } from "@/components/foyer/BoardNotice";
import { Button, Skeleton, buttonClass } from "@/components/ui";
import { ShowtimePicker } from "@/components/showtimes/ShowtimePicker";

interface MovieLite {
  tmdbId: number;
  title: string;
  slug: string;
  poster: string | null;
  language: string;
  duration: number | null;
  certificate?: string;
  genres: string[];
}

/** Straight-to-showtimes view (from "Get tickets" and the assistant's links). */
export default function ShowtimesPage() {
  const { slug } = useParams<{ slug: string }>();
  const { city } = useCityStore();
  const [movie, setMovie] = useState<MovieLite | null>(null);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const colour = usePosterHue(movie?.poster);

  useEffect(() => {
    setFailed(false);
    api
      .get<{ movie: MovieLite }>(`/movies/${slug}`)
      .then((res) => (res.data?.movie ? setMovie(res.data.movie) : setMissing(true)))
      // Only a 404 means the movie is gone; anything else (rate limit, network) can be retried
      .catch((err) => (err instanceof ApiError && err.status === 404 ? setMissing(true) : setFailed(true)));
  }, [slug, attempt]);

  if (missing) {
    return (
      <BoardNotice lines={["Not on", "our s*cre*ens"]} title="Film not found">
        <p>This film isn&apos;t in our listings any more.</p>
        <Link href="/" className={buttonClass()}>See what&apos;s on</Link>
      </BoardNotice>
    );
  }

  if (failed) {
    return (
      <BoardNotice lines={["Back in", "fi*ve mi*ns"]} title="Showtimes could not be loaded">
        <p>We couldn&apos;t load the showtimes. The server may be starting up.</p>
        <Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
      </BoardNotice>
    );
  }

  return (
    <div className="pb-20">
      <header style={colour} className="film-card border-b-2 border-ink transition-colors duration-300">
        <div className="mx-auto flex max-w-7xl items-center gap-5 px-4 py-6 sm:gap-8 sm:px-6 lg:px-8">
          <div className="relative aspect-[2/3] w-24 shrink-0 self-start border-4 border-white bg-ground-deep sm:w-32">
            {movie && <Image src={TMDB_IMAGE.posterSmall(movie.poster)} alt="" fill sizes="128px" className="object-cover" />}
          </div>
          {movie ? (
            <div className="min-w-0">
              <h1 className="font-display text-[clamp(2.1rem,6vw,4.5rem)] !font-black [overflow-wrap:anywhere]">Showtimes for {movie.title}</h1>
              <p className="mt-3 font-semibold">{filmFacts(movie)}</p>
              <Link href={`/movies/${slug}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                About the film
              </Link>
            </div>
          ) : (
            <Skeleton className="h-16 w-2/3" />
          )}
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 lg:px-8">
        {movie && <ShowtimePicker tmdbId={movie.tmdbId} city={city} movieTitle={movie.title} />}
      </div>
    </div>
  );
}
