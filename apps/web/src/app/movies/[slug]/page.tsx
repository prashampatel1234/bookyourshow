"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";
import { TMDB_IMAGE } from "@/lib/constants";
import { filmFacts, type Movie } from "@/lib/types";
import { usePosterHue } from "@/lib/usePosterHue";
import { useCityStore } from "@/stores/city.store";
import { useAssistantStore } from "@/stores/assistant.store";
import { BoardNotice } from "@/components/foyer/BoardNotice";
import { Cast, type CastMember } from "@/components/movie/Cast";
import { Trailer, trailerEmbed } from "@/components/movie/Trailer";
import { ShowtimePicker } from "@/components/showtimes/ShowtimePicker";
import { Button, Skeleton, buttonClass } from "@/components/ui";

interface MovieDetail extends Movie {
  cast: CastMember[];
  director?: string;
  trailerUrl?: string;
}

export default function MovieDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { city } = useCityStore();
  const ask = useAssistantStore((s) => s.ask);
  const [movie, setMovie] = useState<MovieDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const colour = usePosterHue(movie?.poster);

  useEffect(() => {
    setFailed(false);
    api
      .get<{ movie: MovieDetail }>(`/movies/${slug}`)
      .then((res) => setMovie(res.data?.movie ?? null))
      // Only a 404 means the movie is gone; anything else can be retried
      .catch((err) => (err instanceof ApiError && err.status === 404 ? setMovie(null) : setFailed(true)))
      .finally(() => setIsLoading(false));
  }, [slug, attempt]);

  if (isLoading) return <Skeleton className="h-[70vh] !rounded-none" />;

  if (failed) {
    return (
      <BoardNotice lines={["Reel", "mi*ssi*ng"]} title="This film could not be loaded">
        <p>We couldn&apos;t load this film. The server may be starting up.</p>
        <Button onClick={() => { setIsLoading(true); setAttempt((n) => n + 1); }}>Try again</Button>
      </BoardNotice>
    );
  }

  if (!movie) {
    return (
      <BoardNotice lines={["Not on", "our s*cre*ens"]} title="Film not found">
        <p>This film isn&apos;t in our listings any more.</p>
        <Link href="/" className={buttonClass()}>See what&apos;s on</Link>
      </BoardNotice>
    );
  }

  const facts = [
    ["Rating", movie.rating ? `${movie.rating.toFixed(1)} out of 10, from ${movie.voteCount.toLocaleString("en-IN")} votes` : "Not rated yet"],
    ["Director", movie.director],
    ["Released", movie.releaseDate ? new Date(movie.releaseDate).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : null],
    ["Shown in", movie.formats.join(", ")],
  ].filter(([, v]) => v) as [string, string][];

  return (
    <div className="pb-20">
      <section style={colour} className="film-card border-b-2 border-ink transition-colors duration-300">
        <div className="mx-auto grid max-w-7xl gap-x-10 gap-y-8 px-4 pb-10 pt-8 sm:px-6 md:grid-cols-[220px_1fr] lg:grid-cols-[300px_1fr] lg:px-8 lg:pb-12 lg:pt-10">
          <div className="relative aspect-[2/3] w-40 self-start border-8 border-white bg-ground-deep md:w-full">
            <Image src={TMDB_IMAGE.poster(movie.poster)} alt={`${movie.title} poster`} fill sizes="300px" className="object-cover" priority />
          </div>

          <div className="min-w-0">
            <h1 className="lettering text-[clamp(3rem,8vw,6.5rem)] !font-black [overflow-wrap:anywhere]">{movie.title}</h1>
            <p className="mt-4 text-lg font-semibold">{filmFacts(movie)}</p>
            <div className="mt-5 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
              <div>
                <p className="text-[17px] leading-relaxed">{movie.description}</p>
                <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
                  <a href="#showtimes" className={buttonClass({ size: "lg" })}>Choose a show</a>
                  <button
                    onClick={() => ask(`When is ${movie.title} showing, and what's the cheapest good seat?`)}
                    className="min-h-11 font-semibold underline underline-offset-4"
                  >
                    Ask about this film
                  </button>
                </div>
              </div>
              <Trailer title={movie.title} still={TMDB_IMAGE.backdrop(movie.backdrop)} embed={trailerEmbed(movie.trailerUrl)} />
            </div>
            <dl className="mt-8 grid gap-x-10 border-t-2 border-card-ink sm:grid-cols-2">
              {facts.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[84px_1fr] gap-3 border-b border-card-ink/30 py-2">
                  <dt className="font-semibold">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-16 px-4 pt-12 sm:px-6 lg:px-8">
        <section id="showtimes" aria-labelledby="showtimes-title" className="scroll-mt-24">
          <h2 id="showtimes-title" className="font-display mb-5 text-5xl !font-black">Pick a show in {city}</h2>
          <ShowtimePicker tmdbId={movie.tmdbId} city={city} movieTitle={movie.title} />
        </section>
        {movie.cast.length > 0 && <Cast cast={movie.cast} />}
      </div>
    </div>
  );
}
