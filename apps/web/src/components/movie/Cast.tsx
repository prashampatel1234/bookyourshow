import Image from "next/image";
import { TMDB_IMAGE } from "@/lib/constants";

export interface CastMember {
  name: string;
  character?: string;
  photo?: string;
}

export function Cast({ cast }: { cast: CastMember[] }) {
  return (
    <section aria-labelledby="cast-title">
      <h2 id="cast-title" className="font-display mb-5 text-5xl !font-black">Cast</h2>
      <div
        tabIndex={0}
        role="group"
        aria-labelledby="cast-title"
        className="no-scrollbar -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0"
      >
        {cast.slice(0, 14).map((c) => (
          <figure key={`${c.name}-${c.character}`} className="w-32 shrink-0">
            <div className="relative aspect-[3/4] border-4 border-white bg-ground-deep">
              {c.photo ? (
                <Image src={TMDB_IMAGE.profile(c.photo)} alt="" fill sizes="128px" className="object-cover" />
              ) : (
                <span className="font-display absolute inset-0 flex items-center justify-center text-5xl">
                  {c.name.split(" ").map((p) => p[0]).slice(0, 2).join("")}
                </span>
              )}
            </div>
            <figcaption className="mt-2 leading-snug">
              <span className="block font-semibold">{c.name}</span>
              {c.character && <span className="block text-[15px] text-ink-soft">{c.character}</span>}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
