"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { ArrowRight, MessageCircle, Search } from "lucide-react";
import { api } from "@/lib/api";
import { TMDB_IMAGE } from "@/lib/constants";
import { useAssistantStore } from "@/stores/assistant.store";

interface MovieLite {
  _id: string;
  title: string;
  slug: string;
  genres: string[];
  language: string;
  poster: string | null;
  rating: number | null;
}

type Item =
  | { kind: "ask"; label: string }
  | { kind: "movie"; movie: MovieLite }
  | { kind: "link"; label: string; href: string };

const ASK_EXAMPLES = [
  "a thriller tonight after 8 pm",
  "the cheapest IMAX show this weekend",
  "something funny for the family on Sunday",
];

let moviesCache: MovieLite[] | null = null;

/** Opens with ⌘K / Ctrl+K or "/" (outside text fields). */
export function useCommandPaletteShortcut(open: () => void) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      const typing = target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      if ((e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        open();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const ask = useAssistantStore((s) => s.ask);
  const [query, setQuery] = useState("");
  const [movies, setMovies] = useState<MovieLite[]>(moviesCache ?? []);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
    setTimeout(() => inputRef.current?.focus(), 30);
    if (!moviesCache) {
      api
        .get<{ movies: MovieLite[] }>("/movies/now-showing")
        .then((res) => {
          moviesCache = res.data?.movies ?? [];
          setMovies(moviesCache);
        })
        .catch(() => {});
    }
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return [
        ...ASK_EXAMPLES.map((label) => ({ kind: "ask" as const, label })),
        ...movies.slice(0, 5).map((movie) => ({ kind: "movie" as const, movie })),
        { kind: "link", label: "All films", href: "/movies" },
        { kind: "link", label: "My tickets", href: "/bookings" },
      ];
    }
    const matches = movies
      .filter((m) => [m.title, m.language, ...m.genres].some((v) => v?.toLowerCase().includes(q)))
      .slice(0, 6)
      .map((movie) => ({ kind: "movie" as const, movie }));
    const askItem = { kind: "ask" as const, label: query.trim() };
    // A sentence reads like a question for the assistant; a word is probably a title
    return q.includes(" ") || !matches.length ? [askItem, ...matches] : [...matches, askItem];
  }, [query, movies]);

  function choose(item: Item) {
    onClose();
    if (item.kind === "ask") ask(item.label);
    else if (item.kind === "movie") router.push(`/movies/${item.movie.slug}`);
    else router.push(item.href);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && items[active]) {
      e.preventDefault();
      choose(items[active]);
    } else if (e.key === "Escape") {
      onClose();
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-[#1c070d]/75 px-4 pt-[10vh]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search movies or ask the assistant"
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-card border-2 border-card-ink bg-card text-card-ink"
      >
        <div className="flex items-center gap-3 border-b-2 border-card-ink pl-4 pr-2">
          <Search className="h-5 w-5 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Film title, or a question"
            className="h-15 min-w-0 flex-1 text-lg placeholder:text-card-soft !outline-none"
            aria-label="Search movies or ask the assistant"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={`palette-${active}`}
          />
          <button onClick={onClose} className="min-h-11 px-2 text-[15px] font-semibold underline underline-offset-4">Close</button>
        </div>

        <ul id="palette-list" className="max-h-[56vh] overflow-y-auto py-1" role="listbox" aria-label="Results">
          {items.map((item, i) => (
            <li
              key={`${item.kind}-${i}`}
              id={`palette-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(item)}
              className={`flex min-h-13 cursor-pointer items-center gap-3.5 px-4 py-1.5 ${i === active ? "bg-ticket" : ""}`}
            >
              <PaletteItem item={item} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function PaletteItem({ item }: { item: Item }) {
  if (item.kind === "ask") {
    return (
      <>
        <MessageCircle className="h-5 w-7 shrink-0" />
        <span className="truncate">
          Ask: <span className="font-semibold">{item.label}</span>
        </span>
      </>
    );
  }
  if (item.kind === "movie") {
    return (
      <>
        <span className="relative h-10 w-7 shrink-0 bg-card-line">
          {item.movie.poster && <Image src={TMDB_IMAGE.posterThumb(item.movie.poster)} alt="" fill sizes="28px" className="object-cover" />}
        </span>
        <span className="min-w-0">
          <span className="block truncate font-semibold leading-tight">{item.movie.title}</span>
          <span className="block truncate text-[15px] text-card-soft">{[item.movie.language, ...item.movie.genres.slice(0, 2)].join(", ")}</span>
        </span>
      </>
    );
  }
  return (
    <>
      <ArrowRight className="h-5 w-7 shrink-0" />
      <span className="font-semibold">{item.label}</span>
    </>
  );
}
