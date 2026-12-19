// ═══════════════════════════════════════════════════════════════════════════
// BookYourShow — chat assistant tools
//
// Read-only functions the LLM may call to answer with live data instead of
// guessing: movies (Mongo, optionally ranked by the Python RAG service),
// showtimes and prices (Postgres), seat availability (Redis + Postgres) and
// the signed-in user's own bookings.
//
// Safety: every tool is read-only, arguments are validated with zod, and the
// user's identity comes from the verified JWT (ToolContext), never from the
// model's arguments.
// ═══════════════════════════════════════════════════════════════════════════

import { z } from 'zod';
import type Groq from 'groq-sdk';
import { prisma } from '../../config/database.js';
import { env } from '../../config/env.js';
import { Movie } from '../../models/mongo/Movie.js';
import { logger } from '../../middleware/logger.js';
import { getVisibleDates } from '../showtime-generator.service.js';
import { buildSeatPriceMap, hasShowStarted, roundMoney, type SeatLayoutTier } from '../booking.pricing.js';
import { getUnavailableSeats } from '../seat-lock.service.js';

export interface ToolContext {
  userId?: string;
  city: string;
}

type ToolResult = Record<string, unknown>;

interface ChatTool<S extends z.ZodTypeAny> {
  description: string;
  schema: S;
  /** JSON schema sent to the model (kept by hand: small and readable). */
  parameters: Record<string, unknown>;
  requiresAuth?: boolean;
  /** Short label for the chat UI while the tool runs. */
  label: string;
  run: (args: z.infer<S>, ctx: ToolContext) => Promise<ToolResult>;
}

/** Keeps each tool's argument types while storing them in one table. */
function defineTool<S extends z.ZodTypeAny>(tool: ChatTool<S>): ChatTool<z.ZodTypeAny> {
  return tool as unknown as ChatTool<z.ZodTypeAny>;
}

const MAX_SHOWS = 12; // a chat answer should stay scannable; also keeps Groq free-tier token use low
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const HHMM = z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, 'Use 24h HH:MM');

const hhmmToMinutes = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h! * 60 + m!;
};

// ── Helpers ──────────────────────────────────────────────────────────────────

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** "Screen 3 — IMAX" → "IMAX", "Screen 1" → "2D". */
export function screenFormat(screenName: string): string {
  const parts = screenName.split('—');
  return parts.length > 1 ? parts[parts.length - 1]!.trim() : '2D';
}

function dateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function minutesOf(showTime: string): number {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(showTime.trim());
  if (!m) return 0;
  let h = Number(m[1]) % 12;
  if (m[3]!.toUpperCase() === 'PM') h += 12;
  return h * 60 + Number(m[2]);
}

const TIME_WINDOWS: Record<string, [number, number]> = {
  morning: [0, 12 * 60],
  afternoon: [12 * 60, 17 * 60],
  evening: [17 * 60, 21 * 60],
  night: [21 * 60, 24 * 60],
};

function movieCard(m: any) {
  return {
    title: m.title,
    genres: m.genres ?? [],
    language: m.language,
    rating: m.rating ?? null,
    runtimeMinutes: m.duration ?? null,
    formats: m.formats ?? ['2D'],
    status: m.status,
    link: `/movies/${m.slug}`,
  };
}

interface MovieSummary {
  title: string;
  slug: string;
  tmdbId: number;
  genres: string[];
  language: string;
  rating: number;
  duration: number;
  formats: string[];
  status: string;
}

/** Finds a movie by (partial) title: exact → starts-with → contains → text search. */
export async function resolveMovie(title: string): Promise<MovieSummary | null> {
  const t = title.trim();
  const fields = 'title slug tmdbId genres language rating duration formats status';
  const base = { isActive: true };
  for (const pattern of [`^${escapeRegex(t)}$`, `^${escapeRegex(t)}`, escapeRegex(t)]) {
    const found = await Movie.findOne({ ...base, title: { $regex: pattern, $options: 'i' } })
      .sort({ status: 1, popularity: -1 })
      .select(fields)
      .lean<MovieSummary>();
    if (found) return found;
  }
  try {
    return await Movie.findOne({ ...base, $text: { $search: t } }, { score: { $meta: 'textScore' } })
      .sort({ score: { $meta: 'textScore' } })
      .select(fields)
      .lean<MovieSummary>();
  } catch {
    return null; // no text index
  }
}

/** Asks the Python RAG service for semantically similar titles. Optional: null when it is down. */
async function semanticTitles(query: string, limit: number): Promise<string[] | null> {
  try {
    const res = await fetch(`${env.RAG_SERVICE_URL.replace(/\/$/, '')}/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, top_k: limit }),
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { results?: { title: string }[] };
    return (data.results ?? []).map((r) => r.title).filter(Boolean);
  } catch {
    return null;
  }
}

// ── Tools ────────────────────────────────────────────────────────────────────

const searchMovies = defineTool({
  label: 'Searching movies',
  description:
    'Find movies in the BookYourShow catalogue by mood, plot, genre, language or title. ' +
    'Use it for recommendations and "what is playing" questions. Returns at most 8 movies.',
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Free text, e.g. "feel-good family comedy" or a title' },
      genre: { type: 'string', description: 'e.g. Action, Comedy, Horror' },
      language: { type: 'string', description: 'e.g. Hindi, English, Tamil' },
      status: { type: 'string', enum: ['now_showing', 'upcoming'], description: 'Defaults to now_showing' },
    },
  },
  schema: z.object({
    query: z.string().max(200).optional(),
    genre: z.string().max(40).optional(),
    language: z.string().max(40).optional(),
    status: z.enum(['now_showing', 'upcoming']).optional(),
  }),
  async run(args) {
    const filter: Record<string, unknown> = { isActive: true, status: args.status ?? 'now_showing' };
    if (args.genre) filter.genres = { $regex: `^${escapeRegex(args.genre)}`, $options: 'i' };
    if (args.language) filter.language = { $regex: `^${escapeRegex(args.language)}$`, $options: 'i' };
    const fields = 'title slug genres language rating duration formats status';

    // "feel-good comedy" → also filter on the Comedy genre when no genre was given
    if (!args.genre && args.query) {
      const genres: string[] = await Movie.distinct('genres', { isActive: true });
      const words = args.query.toLowerCase().split(/[^a-z-]+/).filter((w) => w.length > 2);
      const hit = genres.find((g) => words.some((w) => g.toLowerCase().startsWith(w.replace(/(ies|s)$/, '')) || w.startsWith(g.toLowerCase())));
      if (hit) filter.genres = hit;
    }

    let movies: any[] = [];
    let ranking = 'rating';
    if (args.query?.trim()) {
      const titles = await semanticTitles(args.query, 12);
      if (titles?.length) {
        const found = await Movie.find({ ...filter, title: { $in: titles } }).select(fields).lean();
        movies = titles.map((t) => found.find((m) => m.title === t)).filter(Boolean);
        ranking = 'semantic (RAG: FAISS + BM25)';
      }
      if (!movies.length) {
        try {
          movies = await Movie.find({ ...filter, $text: { $search: args.query } }, { score: { $meta: 'textScore' } })
            .sort({ score: { $meta: 'textScore' } })
            .select(fields)
            .limit(8)
            .lean();
          ranking = 'keyword';
        } catch {
          /* no text index: fall through */
        }
      }
    }
    if (!movies.length) {
      movies = await Movie.find(filter).sort({ rating: -1, popularity: -1 }).select(fields).limit(8).lean();
      ranking = args.query ? 'top rated (no close match for the query)' : 'top rated';
    }
    return { ranking, count: Math.min(movies.length, 8), movies: movies.slice(0, 8).map(movieCard) };
  },
});

const getShowtimes = defineTool({
  label: 'Checking showtimes',
  description:
    'Find upcoming shows in the user\'s city. Filter by movie (optional: omit it to search ALL movies, ' +
    'e.g. "what\'s on tonight after 8 PM" or "cheapest IMAX this weekend"), date or date range, time, ' +
    'theater and format. Each show has its lowest seat price (fromPrice) and a booking link. ' +
    'Shows that already started are excluded.',
  parameters: {
    type: 'object',
    properties: {
      movie: { type: 'string', description: 'Movie title (partial is fine). Omit to search every movie' },
      date: { type: 'string', description: 'YYYY-MM-DD, or the first day of a range' },
      date_to: { type: 'string', description: 'YYYY-MM-DD, last day of a range (e.g. Sunday for "this weekend")' },
      after: { type: 'string', description: 'Only shows starting at or after this time, 24h HH:MM, e.g. "20:00"' },
      before: { type: 'string', description: 'Only shows starting before this time, 24h HH:MM' },
      time_of_day: { type: 'string', enum: ['morning', 'afternoon', 'evening', 'night'] },
      theater: { type: 'string', description: 'Theater name filter, e.g. "Rajhans"' },
      format: { type: 'string', description: 'e.g. IMAX, 3D, 4DX, 2D' },
      sort: { type: 'string', enum: ['time', 'price'], description: 'price = cheapest first. Default time' },
    },
  },
  schema: z.object({
    movie: z.string().min(1).max(200).optional(),
    date: DATE.optional(),
    date_to: DATE.optional(),
    after: HHMM.optional(),
    before: HHMM.optional(),
    time_of_day: z.enum(['morning', 'afternoon', 'evening', 'night']).optional(),
    theater: z.string().max(100).optional(),
    format: z.string().max(20).optional(),
    sort: z.enum(['time', 'price']).optional(),
  }),
  async run(args, ctx) {
    const movie = args.movie ? await resolveMovie(args.movie) : null;
    if (args.movie && !movie) return { error: `No movie matching "${args.movie}" is in the catalogue.` };

    const visible = getVisibleDates();
    const from = args.date ?? visible[0]!;
    const to = args.date_to ?? args.date ?? visible[visible.length - 1]!;
    const dates = visible.filter((d) => d >= from && d <= to);
    if (!dates.length) {
      return { error: `Bookings are open from ${visible[0]} to ${visible[visible.length - 1]} only.` };
    }

    const rows = await prisma.showtime.findMany({
      where: {
        ...(movie ? { movieTmdbId: movie.tmdbId } : {}),
        status: 'ACTIVE',
        showDate: { in: dates.map((d) => new Date(d)) },
        screen: {
          theater: {
            city: { equals: ctx.city, mode: 'insensitive' },
            isActive: true,
            ...(args.theater ? { name: { contains: args.theater, mode: 'insensitive' } } : {}),
          },
        },
      },
      include: { screen: { include: { theater: { select: { name: true } } } } },
    });

    const window = args.time_of_day ? TIME_WINDOWS[args.time_of_day] : undefined;
    const after = args.after ? hhmmToMinutes(args.after) : undefined;
    const before = args.before ? hhmmToMinutes(args.before) : undefined;
    const upcoming = rows
      .filter((s) => !hasShowStarted(s.showDate, s.showTime))
      .filter((s) => !args.format || screenFormat(s.screen.name).toLowerCase() === args.format.toLowerCase())
      .map((s) => {
        const layout = s.screen.seatLayout as unknown as SeatLayoutTier[];
        return {
          movie: s.movieTitle,
          date: dateOnly(s.showDate),
          time: s.showTime,
          theater: s.screen.theater.name,
          format: screenFormat(s.screen.name),
          fromPrice: roundMoney(Math.min(...layout.map((t) => t.price)) * Number(s.priceMultiplier)),
          link: `/book/${s.id}`, // the showtime id is the last path segment
          _minutes: minutesOf(s.showTime),
          _order: s.showDate.getTime() + minutesOf(s.showTime) * 60_000,
        };
      })
      .sort((a, b) => (args.sort === 'price' ? a.fromPrice - b.fromPrice : 0) || a._order - b._order)
      .map(({ _order, ...show }) => show);

    const inWindow = upcoming.filter(
      ({ _minutes: m }) =>
        (!window || (m >= window[0] && m < window[1])) &&
        (after === undefined || m >= after) &&
        (before === undefined || m < before),
    );
    const forModel = (list: typeof upcoming) =>
      list.slice(0, MAX_SHOWS).map(({ _minutes, ...show }) => (movie ? { ...show, movie: undefined } : show));

    const shows = inWindow;
    const total = shows.length;
    return {
      ...(movie ? { movie: movieCard(movie) } : { movies: [...new Set(shows.map((s) => s.movie))].length }),
      city: ctx.city,
      searched: { from: dates[0], to: dates[dates.length - 1] },
      totalShows: total,
      truncated: total > MAX_SHOWS ? `Only the first ${MAX_SHOWS} of ${total} shows are listed. Mention the total and offer to narrow by movie, time, theater or format.` : undefined,
      sortedBy: args.sort ?? 'time',
      shows: forModel(shows),
      // Nothing at the requested time: offer the other shows instead of a dead end
      ...(total === 0 && upcoming.length > 0
        ? { note: 'No shows at the requested time. otherTimes lists shows at other times: say so and offer them with their links.', otherTimes: forModel(upcoming) }
        : {}),
    };
  },
});


const getSeatPrices = defineTool({
  label: 'Checking seat prices',
  description:
    'Exact ticket price per seat tier and how many seats are still free for one showtime ' +
    '(the id is the last part of a show link from get_showtimes).',
  parameters: {
    type: 'object',
    properties: { showtime_id: { type: 'string', description: 'The id at the end of a show link (/book/<id>)' } },
    required: ['showtime_id'],
  },
  // Accepts the bare id or the whole "/book/<id>" link the model saw
  schema: z.object({
    showtime_id: z.preprocess((v) => (typeof v === 'string' ? v.trim().split('/').pop() : v), z.guid()),
  }),
  async run({ showtime_id }) {
    const s = await prisma.showtime.findUnique({
      where: { id: showtime_id },
      include: { screen: { include: { theater: { select: { name: true } } } } },
    });
    if (!s || s.status !== 'ACTIVE') return { error: 'That showtime does not exist or was cancelled.' };

    const layout = s.screen.seatLayout as unknown as SeatLayoutTier[];
    const seats = buildSeatPriceMap(layout, s.screen.cols);
    const { booked, held } = await getUnavailableSeats(s.id);
    const taken = new Set([...booked, ...held]);

    const tiers = new Map<string, { tier: string; price: number; total: number; available: number }>();
    for (const [seatId, { tier, price }] of seats) {
      const entry = tiers.get(tier) ?? { tier, price: roundMoney(price * Number(s.priceMultiplier)), total: 0, available: 0 };
      entry.total++;
      if (!taken.has(seatId)) entry.available++;
      tiers.set(tier, entry);
    }

    return {
      movie: s.movieTitle,
      theater: s.screen.theater.name,
      screen: s.screen.name,
      format: screenFormat(s.screen.name),
      date: dateOnly(s.showDate),
      time: s.showTime,
      started: hasShowStarted(s.showDate, s.showTime),
      currency: 'INR',
      tiers: [...tiers.values()],
      link: `/book/${s.id}`,
    };
  },
});

const listTheaters = defineTool({
  label: 'Looking up theaters',
  description:
    'List the theaters in the user\'s city with their screens, formats (IMAX, 3D, 4DX…) and seat types ' +
    '(Classic, Prime, Prime Plus, Recliner…).',
  parameters: { type: 'object', properties: {} },
  schema: z.object({}),
  async run(_args, ctx) {
    const theaters = await prisma.theater.findMany({
      where: { city: { equals: ctx.city, mode: 'insensitive' }, isActive: true },
      include: { screens: { where: { isActive: true }, select: { name: true, seatLayout: true } } },
      orderBy: { name: 'asc' },
    });
    const tiersOf = (layout: unknown) => (layout as SeatLayoutTier[]).map((t) => t.tier);
    return {
      city: ctx.city,
      theaters: theaters.map((t) => ({
        name: t.name,
        address: t.address,
        formats: [...new Set(t.screens.map((sc) => screenFormat(sc.name)))],
        seatTypes: [...new Set(t.screens.flatMap((sc) => tiersOf(sc.seatLayout)))],
        screens: t.screens.map((sc) => ({ name: sc.name, seatTypes: tiersOf(sc.seatLayout) })),
      })),
    };
  },
});

const getMyBookings = defineTool({
  label: 'Fetching your bookings',
  requiresAuth: true,
  description: 'The signed-in user\'s 5 most recent bookings with status, seats, amount and a link.',
  parameters: { type: 'object', properties: {} },
  schema: z.object({}),
  async run(_args, ctx) {
    const bookings = await prisma.booking.findMany({
      where: { userId: ctx.userId! },
      orderBy: { bookedAt: 'desc' },
      take: 5,
      include: { showtime: { include: { screen: { include: { theater: { select: { name: true } } } } } } },
    });
    return {
      bookings: bookings.map((b) => ({
        bookingId: b.id,
        movie: b.movieTitle,
        theater: b.showtime.screen.theater.name,
        date: dateOnly(b.showtime.showDate),
        time: b.showtime.showTime,
        seats: (b.seats as { id: string }[]).map((s) => s.id),
        amount: Number(b.totalAmount),
        status: b.status,
        link: `/bookings/${b.id}`,
      })),
    };
  },
});

export const CHAT_TOOLS = {
  search_movies: searchMovies,
  get_showtimes: getShowtimes,
  get_seat_prices: getSeatPrices,
  list_theaters: listTheaters,
  get_my_bookings: getMyBookings,
} as const;

export type ChatToolName = keyof typeof CHAT_TOOLS;

/** Tool definitions for the model; get_my_bookings only for signed-in users. */
export function toolDefinitions(ctx: ToolContext): Groq.Chat.Completions.ChatCompletionTool[] {
  return Object.entries(CHAT_TOOLS)
    .filter(([, t]) => !t.requiresAuth || ctx.userId)
    .map(([name, t]) => ({
      type: 'function' as const,
      function: { name, description: t.description, parameters: t.parameters },
    }));
}

export function toolLabel(name: string): string {
  return (CHAT_TOOLS as Record<string, { label: string }>)[name]?.label ?? 'Working';
}

/** Validates arguments and runs a tool. Never throws: errors go back to the model as data. */
export async function runTool(name: string, rawArgs: string, ctx: ToolContext): Promise<ToolResult> {
  const tool = (CHAT_TOOLS as Record<string, ChatTool<z.ZodTypeAny>>)[name];
  if (!tool) return { error: `Unknown tool "${name}"` };
  if (tool.requiresAuth && !ctx.userId) return { error: 'The user must sign in to see their bookings.' };

  let json: unknown;
  try {
    json = rawArgs?.trim() ? JSON.parse(rawArgs) : {};
  } catch {
    return { error: 'Arguments were not valid JSON' };
  }
  const parsed = tool.schema.safeParse(json);
  if (!parsed.success) {
    return { error: `Invalid arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}` };
  }
  try {
    return await tool.run(parsed.data, ctx);
  } catch (err: any) {
    logger.error(`Chat tool ${name} failed: ${err.message}`);
    return { error: 'That lookup failed. Tell the user to try again shortly.' };
  }
}
