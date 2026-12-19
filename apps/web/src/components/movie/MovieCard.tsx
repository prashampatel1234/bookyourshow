import Link from "next/link";
import Image from "next/image";
import { TMDB_IMAGE } from "@/lib/constants";
import { runtime, type Movie } from "@/lib/types";
import { Skeleton } from "@/components/ui/Skeleton";

export type CardMovie = Pick<Movie, "title" | "slug" | "poster" | "rating" | "language" | "duration"> & { formats?: string[] };

/** A poster on the wall with a plain caption under it. */
export function MovieCard({ movie }: { movie: CardMovie }) {
  const bigFormats = (movie.formats ?? []).filter((f) => f !== "2D");
  return (
    <Link href={`/movies/${movie.slug}`} className="group block" aria-label={`${movie.title}: details and tickets`}>
      <div className="relative aspect-[2/3] border-4 border-white bg-ground-deep transition-transform duration-150 group-hover:-translate-y-1">
        <Image
          src={TMDB_IMAGE.poster(movie.poster)}
          alt=""
          fill
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
          className="object-cover"
        />
      </div>
      <h3 className="mt-2.5 line-clamp-2 text-[17px] font-semibold leading-snug underline-offset-4 group-hover:underline">{movie.title}</h3>
      <p className="mt-0.5 text-[15px] text-ink-soft">
        {[movie.language, runtime(movie.duration)].filter(Boolean).join(", ")}
        <span className="block">{[movie.rating ? `Rated ${movie.rating.toFixed(1)}` : null, ...bigFormats].filter(Boolean).join(", ")}</span>
      </p>
    </Link>
  );
}

export function MovieCardSkeleton() {
  return (
    <div>
      <Skeleton className="aspect-[2/3]" />
      <Skeleton className="mt-3 h-5 w-3/4" />
      <Skeleton className="mt-2 h-4 w-1/2" />
    </div>
  );
}
