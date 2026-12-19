// Shapes returned by the API, shared across pages.

export interface Movie {
  _id: string;
  tmdbId: number;
  title: string;
  slug: string;
  genres: string[];
  language: string;
  rating: number | null;
  voteCount: number;
  duration: number | null;
  poster: string | null;
  backdrop: string | null;
  description: string;
  releaseDate: string | null;
  certificate?: string;
  formats: string[];
  status?: "now_showing" | "upcoming" | "ended";
}

export interface ShowtimeListItem {
  id: string;
  movieTmdbId: number;
  movieTitle: string;
  showDate: string;
  showTime: string;
  priceMultiplier: string;
  screen: {
    id: string;
    name: string;
    seatLayout: { tier: string; rows: number[]; price: number }[];
    theater: { id: string; name: string; city: string; address: string | null };
  };
}

/** "Screen 3 — IMAX" → "IMAX"; plain screens are 2D. */
export function screenFormat(screenName: string): string {
  const parts = screenName.split("—");
  return parts.length > 1 ? parts[parts.length - 1]!.trim() : "2D";
}

/** Cheapest seat of a show, as the server will charge it. */
export function fromPrice(st: Pick<ShowtimeListItem, "priceMultiplier" | "screen">): number {
  const min = Math.min(...st.screen.seatLayout.map((t) => t.price));
  return Math.round(min * Number(st.priceMultiplier) * 100) / 100;
}

export function runtime(minutes: number | null | undefined): string | null {
  if (!minutes) return null;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

/** Today's date in India (YYYY-MM-DD), regardless of the browser's timezone. */
export function istDate(offsetDays = 0): string {
  return new Date(Date.now() + 5.5 * 3600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

/** "English, 2h 32m, U/A 13+, Action" */
export function filmFacts(m: Pick<Movie, "language" | "duration" | "certificate" | "genres">): string {
  return [m.language, runtime(m.duration), m.certificate, ...m.genres.slice(0, 2)].filter(Boolean).join(", ");
}
