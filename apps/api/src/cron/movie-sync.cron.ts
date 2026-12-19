import cron, { type ScheduledTask } from 'node-cron';
import { env } from '../config/env.js';
import { logger } from '../middleware/logger.js';
import { syncMoviesFromTMDB } from '../services/movie-sync.service.js';

// ═══════════════════════════════════════════════════════════════════════════
// Movie Sync Cron Job
// ═══════════════════════════════════════════════════════════════════════════
let syncTask: ScheduledTask | null = null;
let startupTimer: NodeJS.Timeout | null = null;

export function startMovieSyncCron(): void {
  // Don't start cron if no TMDB API key configured
  if (!env.TMDB_API_KEY) {
    logger.warn('⚠️ TMDB_API_KEY not set — movie sync cron disabled');
    return;
  }

  // ── Startup Sync ────────────────────────────────────────────────────────
  // Run a sync 15 seconds after server starts so movies are always fresh
  // after any deploy — without needing any manual intervention.
  startupTimer = setTimeout(async () => {
    logger.info('🚀 Running startup TMDB sync (15s after boot)...');
    try {
      const result = await syncMoviesFromTMDB();
      logger.info(`✅ Startup sync done: ${result.totalMovies} now-showing movies`);
    } catch (err) {
      logger.error('❌ Startup sync failed:', err);
    }
  }, 15_000);

  // ── Recurring Schedule ──────────────────────────────────────────────────
  // Production: hourly | Development: every 30 minutes.
  // TMDB has no push/webhook for list changes and recomputes popularity about
  // daily, so hourly polling keeps us within an hour of TMDB's "In Theaters"
  // list. One sync is ~25 TMDB requests, far below its rate limit.
  const schedule = env.NODE_ENV === 'production'
    ? '0 * * * *'      // Every hour, on the hour (IST)
    : '*/30 * * * *';  // Every 30 minutes in dev

  syncTask = cron.schedule(schedule, async () => {
    logger.info(`⏰ Cron triggered: TMDB movie sync (schedule: ${schedule})`);
    try {
      const result = await syncMoviesFromTMDB();
      logger.info(`✅ Cron sync done: ${result.totalMovies} now-showing movies`);
    } catch (error) {
      logger.error('Cron sync failed:', error);
    }
  }, {
    timezone: 'Asia/Kolkata',
  });

  logger.info(`🕐 Movie sync cron started (${schedule}, IST) + startup sync in 15s`);
}

export function stopMovieSyncCron(): void {
  if (startupTimer) {
    clearTimeout(startupTimer);
    startupTimer = null;
  }
  if (syncTask) {
    syncTask.stop();
    syncTask = null;
    logger.info('🛑 Movie sync cron stopped');
  }
}
