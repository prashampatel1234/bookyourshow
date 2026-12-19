import { prisma } from '../config/database.js';
import { logger } from '../middleware/logger.js';
import { redis } from '../config/redis.js';
import { Movie } from '../models/mongo/Movie.js';

// ═══════════════════════════════════════════════════════════════════════════
// Showtime Auto-Generator
// Generates realistic showtimes based on:
//   - Real movies from MongoDB (now_showing)
//   - Real theaters/screens from PostgreSQL
//   - Time-of-day pricing (morning cheaper, night expensive)
//   - Weekend density (more shows, more pre-booked seats)
//   - Movie format matching (IMAX movies → IMAX screens only)
// ═══════════════════════════════════════════════════════════════════════════

// ── Show time slots ─────────────────────────────────────────────────────
const WEEKDAY_SLOTS = [
  { time: '09:30 AM', priceMultiplier: 0.85 },  // Morning — cheapest
  { time: '12:45 PM', priceMultiplier: 1.00 },  // Afternoon — base
  { time: '04:00 PM', priceMultiplier: 1.00 },  // Afternoon — base
  { time: '07:15 PM', priceMultiplier: 1.15 },  // Evening — slightly more
  { time: '10:00 PM', priceMultiplier: 1.25 },  // Late night — most expensive
];

const WEEKEND_SLOTS = [
  { time: '09:00 AM', priceMultiplier: 0.90 },
  { time: '10:30 AM', priceMultiplier: 1.00 },
  { time: '12:30 PM', priceMultiplier: 1.10 },
  { time: '01:45 PM', priceMultiplier: 1.10 },
  { time: '03:30 PM', priceMultiplier: 1.10 },
  { time: '05:00 PM', priceMultiplier: 1.15 },
  { time: '07:00 PM', priceMultiplier: 1.25 },
  { time: '09:00 PM', priceMultiplier: 1.30 },
  { time: '10:30 PM', priceMultiplier: 1.35 },
];

// ── Pre-booking simulation ──────────────────────────────────────────────
// Returns an array of seat IDs that are "already booked" to simulate realism
function generatePreBookedSeats(
  _rows: number,
  cols: number,
  seatLayout: { tier: string; rows: number[]; price: number }[],
  isWeekend: boolean,
  isEvening: boolean,
): string[] {
  // Higher occupancy on weekends and evenings
  let occupancyRate: number;
  if (isWeekend && isEvening) {
    occupancyRate = 0.30 + Math.random() * 0.15; // 30-45%
  } else if (isWeekend) {
    occupancyRate = 0.20 + Math.random() * 0.15; // 20-35%
  } else if (isEvening) {
    occupancyRate = 0.15 + Math.random() * 0.10; // 15-25%
  } else {
    occupancyRate = 0.05 + Math.random() * 0.10; // 5-15%
  }

  const allSeats: string[] = [];
  for (const tier of seatLayout) {
    for (const rowIndex of tier.rows) {
      const rowLabel = String.fromCharCode(65 + rowIndex);
      // Recliner rows have fewer seats (10 instead of cols)
      const seatCount = tier.tier === 'Recliner' ? Math.min(cols, 10) : cols;
      for (let col = 1; col <= seatCount; col++) {
        allSeats.push(`${rowLabel}${col}`);
      }
    }
  }

  const numToBook = Math.floor(allSeats.length * occupancyRate);
  // Shuffle and pick
  const shuffled = allSeats.sort(() => Math.random() - 0.5);
  return shuffled.slice(0, numToBook);
}

// ── Format detection for screen matching ────────────────────────────────
function getScreenFormat(screenName: string): string {
  const name = screenName.toLowerCase();
  if (name.includes('imax') || name.includes('macro')) return 'IMAX';
  if (name.includes('4dx')) return '4DX';
  if (name.includes('3d')) return '3D';
  return 'Standard';
}

function movieSupportsFormat(movieFormats: string[], screenFormat: string): boolean {
  if (screenFormat === 'Standard') return true; // All movies play on standard
  return movieFormats.includes(screenFormat);
}

// ═══════════════════════════════════════════════════════════════════════════
// Main Generator: realistic cinema scheduling with guaranteed coverage
//
//   1. Specialty screens (IMAX / 3D / 4DX) are planned first, using movies
//      released in that format (a screen with no matching movie plays 2D).
//   2. Each screen rotates a small set of movies through the day's slots.
//      Movies are picked "least-scheduled first", so every active movie gets
//      showtimes on every date; the set grows from 2 per screen if needed.
//   3. Plans are deterministic per date, so re-running never churns showtimes.
//   4. A showtime that already has bookings is never touched.
// ═══════════════════════════════════════════════════════════════════════════
type PlanMovie = { tmdbId: number; title: string; formats: string[]; rank: number };
type PlanScreen = { id: string; rows: number; cols: number; seatLayout: unknown; format: string; theaterScreens: number };

export function planScreenMovies(
  screens: PlanScreen[],
  movies: PlanMovie[],
  dayIndex: number,
  maxPerScreen: number,
): Map<string, PlanMovie[]> {
  const compatibleFor = (screen: PlanScreen) => {
    const list = movies.filter((m) => movieSupportsFormat(m.formats, screen.format));
    return list.length > 0 ? list : movies;
  };
  const order = [...screens].sort(
    (a, b) => compatibleFor(a).length - compatibleFor(b).length || a.id.localeCompare(b.id),
  );

  const minPerScreen = Math.max(2, Math.ceil(movies.length / Math.max(screens.length, 1)));
  for (let perScreen = minPerScreen; perScreen <= maxPerScreen; perScreen++) {
    const coverage = new Map<number, number>(movies.map((m) => [m.tmdbId, 0]));
    const plan = new Map<string, PlanMovie[]>();

    for (const screen of order) {
      const picks = [...compatibleFor(screen)]
        .sort(
          (a, b) =>
            coverage.get(a.tmdbId)! - coverage.get(b.tmdbId)! ||
            // rotate tie-breaks by day so screens vary across the week
            ((a.rank + dayIndex) % movies.length) - ((b.rank + dayIndex) % movies.length),
        )
        .slice(0, perScreen);
      for (const m of picks) coverage.set(m.tmdbId, coverage.get(m.tmdbId)! + 1);
      plan.set(screen.id, picks);
    }

    const uncovered = [...coverage.values()].filter((c) => c === 0).length;
    if (uncovered === 0 || perScreen === maxPerScreen) {
      if (uncovered > 0) logger.warn(`⚠️ ${uncovered} movies could not be scheduled (not enough screens/slots)`);
      return plan;
    }
  }
  return new Map();
}

export async function generateShowtimesForDates(dates: string[]): Promise<number> {
  let totalWritten = 0;

  const screens = await prisma.screen.findMany({
    where: { isActive: true, theater: { isActive: true } },
    include: { theater: true },
  });
  if (screens.length === 0) {
    logger.warn('No active screens found — cannot generate showtimes');
    return 0;
  }

  const movieDocs = await Movie.find({ status: 'now_showing', isActive: true }).sort({ popularity: -1 }).lean();
  if (movieDocs.length === 0) {
    logger.warn('No active movies found — cannot generate showtimes');
    return 0;
  }
  const movies: PlanMovie[] = movieDocs.map((m, i) => ({
    tmdbId: m.tmdbId,
    title: m.title,
    formats: m.formats?.length ? m.formats : ['2D'],
    rank: i,
  }));

  const screensPerTheater = new Map<string, number>();
  for (const s of screens) screensPerTheater.set(s.theaterId, (screensPerTheater.get(s.theaterId) ?? 0) + 1);
  const planScreens: PlanScreen[] = screens.map((s) => ({
    id: s.id,
    rows: s.rows,
    cols: s.cols,
    seatLayout: s.seatLayout,
    format: getScreenFormat(s.name),
    theaterScreens: screensPerTheater.get(s.theaterId)!,
  }));

  logger.info(`🎬 Generating showtimes for ${dates.length} dates across ${screensPerTheater.size} theaters (${screens.length} screens) with ${movies.length} movies`);

  for (const dateStr of dates) {
    const dateObj = new Date(dateStr);
    const dayOfWeek = dateObj.getUTCDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 5 || dayOfWeek === 6;
    const daySlots = isWeekend ? WEEKEND_SLOTS : WEEKDAY_SLOTS;
    const dayIndex = Math.floor(dateObj.getTime() / 86_400_000);

    // Smaller theaters run fewer weekday shows
    const slotsFor = (screen: PlanScreen) => (!isWeekend && screen.theaterScreens <= 2 ? daySlots.slice(0, 4) : daySlots);
    const maxPerScreen = Math.min(...planScreens.map((s) => slotsFor(s).length));
    const plan = planScreenMovies(planScreens, movies, dayIndex, maxPerScreen);

    // Existing showtimes for this date, with whether anyone has booked them
    const existing = await prisma.showtime.findMany({
      where: { showDate: dateObj },
      select: { id: true, screenId: true, showTime: true, movieTmdbId: true, _count: { select: { bookings: true } } },
    });
    const existingByKey = new Map(existing.map((e) => [`${e.screenId}|${e.showTime}`, e]));

    for (const screen of planScreens) {
      const screenMovies = plan.get(screen.id);
      if (!screenMovies?.length) continue;
      const seatLayout = screen.seatLayout as { tier: string; rows: number[]; price: number }[];

      const slots = slotsFor(screen);
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i]!;
        const movie = screenMovies[i % screenMovies.length]!;
        const current = existingByKey.get(`${screen.id}|${slot.time}`);

        try {
          if (current) {
            if (current._count.bookings > 0 || current.movieTmdbId === movie.tmdbId) continue; // never touch sold shows
            await prisma.showtime.update({
              where: { id: current.id },
              data: { movieTmdbId: movie.tmdbId, movieTitle: movie.title, priceMultiplier: slot.priceMultiplier, status: 'ACTIVE' },
            });
          } else {
            const isEvening = slot.time.includes('PM') && !slot.time.startsWith('12') && parseInt(slot.time.split(':')[0]!) >= 5;
            await prisma.showtime.create({
              data: {
                movieTmdbId: movie.tmdbId,
                movieTitle: movie.title,
                screenId: screen.id,
                showDate: dateObj,
                showTime: slot.time,
                priceMultiplier: slot.priceMultiplier,
                bookedSeats: generatePreBookedSeats(screen.rows, screen.cols, seatLayout, isWeekend, isEvening),
              },
            });
          }
          totalWritten++;
        } catch (err: any) {
          logger.warn(`Failed to write showtime: ${err.message}`);
        }
      }
    }

    logger.info(`📅 ${dateStr} (${isWeekend ? 'weekend' : 'weekday'}): schedule applied`);
  }

  logger.info(`✅ Showtimes created/updated: ${totalWritten}`);

  if (totalWritten > 0) {
    const keys = await redis.keys('bys:showtimes:list:*');
    if (keys.length > 0) {
      await redis.del(...keys);
      logger.info(`🗑️ Invalidated ${keys.length} showtime cache keys`);
    }
  }

  return totalWritten;
}

// ═══════════════════════════════════════════════════════════════════════════
// Determine which dates should currently have showtimes
//
// Real cinema release schedule (IST):
//   Sunday 12PM    → Mon, Tue, Wed become bookable
//   Wednesday 6PM  → Thu, Fri become bookable
//   Friday 6PM     → Sat, Sun become bookable
//
// For our deployed app we always show the next 7 days from today so users
// can always browse and book. The cron controls WHEN new slots are generated
// (simulating real cinema booking windows opening), but catch-up on startup
// ensures the full window is always populated.
// ═══════════════════════════════════════════════════════════════════════════
export function getVisibleDates(): string[] {
  // Always compute in IST (UTC+5:30)
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  const nowUTC = new Date();
  const nowIST = new Date(nowUTC.getTime() + IST_OFFSET_MS);

  const todayIST = new Date(nowIST);
  todayIST.setUTCHours(0, 0, 0, 0);

  const formatDate = (d: Date): string => {
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  // Always include today + next 6 days = 7 days total visible window
  const dates: string[] = [];
  for (let offset = 0; offset <= 6; offset++) {
    const d = new Date(todayIST);
    d.setUTCDate(todayIST.getUTCDate() + offset);
    dates.push(formatDate(d));
  }

  return dates;
}

// ═══════════════════════════════════════════════════════════════════════════
// Catch-up: ensure showtimes for all visible dates use CURRENT movies
// Called on server startup — also cleans stale/wrong movie showtimes
// ═══════════════════════════════════════════════════════════════════════════
export async function catchUpShowtimes(): Promise<void> {
  const visibleDates = getVisibleDates();
  logger.info(`📅 Catch-up checking ${visibleDates.length} visible dates: ${visibleDates.join(', ')}`);

  // Get current valid movie tmdbIds from MongoDB
  const currentMovies = await Movie.find({ status: 'now_showing', isActive: true })
    .select('tmdbId')
    .lean();
  const validTmdbIds = new Set(currentMovies.map(m => m.tmdbId));

  if (validTmdbIds.size === 0) {
    logger.warn('⚠️ No active movies in MongoDB — skipping catch-up');
    return;
  }

  logger.info(`🎬 ${validTmdbIds.size} valid movies in MongoDB`);

  // For each visible date, check if it has valid showtimes
  const datesToRegenerate: string[] = [];

  for (const dateStr of visibleDates) {
    const dateObj = new Date(dateStr);

    // Count showtimes for this date
    const totalCount = await prisma.showtime.count({
      where: { showDate: dateObj, status: 'ACTIVE' },
    });

    if (totalCount === 0) {
      datesToRegenerate.push(dateStr);
      continue;
    }

    // Check if any showtimes reference movies NOT in our current list (stale check)
    const staleCount = await prisma.showtime.count({
      where: {
        showDate: dateObj,
        status: 'ACTIVE',
        movieTmdbId: { notIn: Array.from(validTmdbIds) },
        bookings: { none: {} },
      },
    });

    if (staleCount > 0) {
      logger.info(`🗑️ ${dateStr}: found ${staleCount} stale showtimes — cleaning`);
      await prisma.showtime.deleteMany({
        where: {
          showDate: dateObj,
          status: 'ACTIVE',
          movieTmdbId: { notIn: Array.from(validTmdbIds) },
          bookings: { none: {} },
        },
      });
      datesToRegenerate.push(dateStr);
      continue;
    }

    // New check: Are all current valid movies playing on this date?
    // Get unique movie IDs scheduled for this date
    const scheduledMovies = await prisma.showtime.findMany({
      where: { showDate: dateObj, status: 'ACTIVE' },
      select: { movieTmdbId: true },
      distinct: ['movieTmdbId'],
    });
    
    const scheduledIds = new Set(scheduledMovies.map(m => m.movieTmdbId));
    
    // Check if any valid movie is missing
    const missingMovies = Array.from(validTmdbIds).filter(id => !scheduledIds.has(id));
    
    if (missingMovies.length > 0) {
      logger.info(`⚠️ ${dateStr}: ${missingMovies.length} active movies have NO showtimes! Regenerating.`);
      datesToRegenerate.push(dateStr);
    } else {
      logger.info(`✅ ${dateStr}: ${totalCount} valid showtimes — all movies scheduled OK`);
    }
  }

  if (datesToRegenerate.length === 0) {
    logger.info('✅ All visible dates have valid showtimes for current movies');
    return;
  }

  logger.info(`🔄 Regenerating showtimes for ${datesToRegenerate.length} dates: ${datesToRegenerate.join(', ')}`);
  await generateShowtimesForDates(datesToRegenerate);
}

