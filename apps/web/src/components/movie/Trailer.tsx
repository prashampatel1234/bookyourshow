"use client";

import { useState } from "react";
import Image from "next/image";
import { Play } from "lucide-react";
import { Modal } from "@/components/ui";

/** "https://www.youtube.com/watch?v=KEY" → privacy-friendly embed URL */
export function trailerEmbed(url?: string): string | null {
  if (!url) return null;
  const id = /(?:v=|youtu\.be\/|embed\/)([\w-]{11})/.exec(url)?.[1];
  return id ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0` : null;
}

/** A still from the film, pinned up like a lobby card. Plays the trailer if there is one. */
export function Trailer({ title, still, embed }: { title: string; still: string; embed: string | null }) {
  const [open, setOpen] = useState(false);
  const picture = <Image src={still} alt="" fill priority sizes="(max-width: 1024px) 100vw, 720px" className="object-cover" />;

  if (!embed) return <div className="relative aspect-video border-8 border-white bg-ground-deep">{picture}</div>;

  return (
    <>
      <button onClick={() => setOpen(true)} className="group relative block aspect-video w-full border-8 border-white bg-ground-deep">
        {picture}
        <span className="font-display absolute bottom-0 left-0 flex min-h-13 items-center gap-2.5 bg-ticket px-4 text-2xl text-card-ink group-hover:bg-white">
          <Play className="h-5 w-5 fill-current" /> Watch trailer
        </span>
      </button>
      <Modal isOpen={open} onClose={() => setOpen(false)} title={`${title} trailer`} wide>
        <iframe
          src={embed}
          title={`${title} trailer`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          className="aspect-video w-full bg-black"
        />
      </Modal>
    </>
  );
}
