// Times of day as the API sends them ("07:15 PM"), in India's timezone.
import { api } from "./api";
import type { ShowtimeListItem } from "./types";

/** Every matching show. The API sends at most 50 at a time, and a Saturday has over 100. */
export async function fetchShowtimes(query: { city: string; date?: string; movieTmdbId?: number }): Promise<ShowtimeListItem[]> {
  type Page = { showtimes: ShowtimeListItem[]; pagination?: { totalPages: number } };
  const page = (n: number) => api.get<Page>("/showtimes", { ...query, limit: 50, page: n });
  const first = await page(1);
  const others = Math.max(0, (first.data?.pagination?.totalPages ?? 1) - 1);
  const rest = await Promise.all(Array.from({ length: others }, (_, i) => page(i + 2)));
  return [first, ...rest].flatMap((r) => r.data?.showtimes ?? []);
}

/** "07:15 PM" → minutes after midnight (1155). */
export function minutesOf(time: string): number {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(time.trim());
  if (!m) return 0;
  return ((Number(m[1]) % 12) + (m[3]!.toUpperCase() === "PM" ? 12 : 0)) * 60 + Number(m[2]);
}

/** Minutes after midnight → "7:15 pm". Wraps past midnight. */
export function clock(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  const hour = Math.floor(m / 60);
  return `${hour % 12 || 12}:${String(m % 60).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
}

/** "07:15 PM" → "7:15 pm" */
export const showClock = (time: string) => clock(minutesOf(time));

/** Minutes after midnight in India right now. */
export function istMinutesNow(): number {
  const d = new Date(Date.now() + 5.5 * 3600_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

export const byTime = (a: Pick<ShowtimeListItem, "showTime">, b: Pick<ShowtimeListItem, "showTime">) =>
  minutesOf(a.showTime) - minutesOf(b.showTime);

/** Show dates are calendar days in India, sent as midnight UTC: "Wed, 16 Dec". */
export function showDay(date: string | Date): string {
  return new Date(date).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

/** "PVR INOX — Acropolis Mall" → "Acropolis Mall" where space is tight. */
export function shortTheater(name: string): string {
  return name.split("—").pop()!.trim();
}
