import { env } from './config/env.js';
import { connectPostgres } from './config/database.js';
import { connectMongoDB } from './config/mongodb.js';
import { connectRedis } from './config/redis.js';
import { connectKafka } from './config/kafka.js';
import { startOutboxRelay, stopOutboxRelay } from './events/outbox.js';
import { bootstrapDatabase } from './bootstrap/bootstrap.js';
import { logger } from './middleware/logger.js';
import app from './app.js';

// Cron Jobs
import { startMovieSyncCron } from './cron/movie-sync.cron.js';
import { startShowtimeScheduler } from './cron/showtime-scheduler.cron.js';
import { startBookingExpiryJob } from './cron/booking-expiry.cron.js';
import { assertPaymentConfigSafe } from './services/payment.service.js';

// ── Start Server ────────────────────────────────────────────────────────────
async function bootstrap(): Promise<void> {
  try {
    logger.info('🚀 Starting BookYourShow API...');

    // Connect to all databases
    await connectPostgres();
    await connectMongoDB();

    // Migration: assign deterministic rating to existing unrated movies
    try {
      const { Movie } = await import('./models/mongo/Movie.js');
      const unrated = await Movie.find({ rating: null });
      for (const m of unrated) {
        const rating = Math.round(((m.tmdbId % 40) + 50)) / 10;
        await Movie.updateOne({ _id: m._id }, { $set: { rating } });
      }
      if (unrated.length > 0) {
        logger.info(`✨ Migrated ${unrated.length} unrated movies with deterministic fallback ratings.`);
      }
    } catch (err) {
      logger.warn('Migration failed (non-fatal):', err);
    }
    await bootstrapDatabase();
    await connectRedis();
    await connectKafka();
    assertPaymentConfigSafe();

    // Start HTTP server
    // Start cron jobs
    startMovieSyncCron();
    startShowtimeScheduler();
    startBookingExpiryJob();
    startOutboxRelay();

    app.listen(env.API_PORT, () => {
      logger.info(`✅ API running on http://localhost:${env.API_PORT}`);
      logger.info(`📡 Health check: http://localhost:${env.API_PORT}/api/v1/health`);
      logger.info(`🎬 Movies: http://localhost:${env.API_PORT}/api/v1/movies`);
      logger.info(`🌍 Environment: ${env.NODE_ENV}`);

      // ── Cache Warm-Up ───────────────────────────────────────────────────
      // Pre-populate now-showing and movies list caches after server boots.
      // Runs asynchronously so it never delays startup.
      warmUpCache().catch((err) => logger.warn('Cache warm-up failed (non-fatal):', err));
    });
  } catch (error) {
    logger.error('❌ Failed to start server:', error);
    process.exit(1);
  }
}

// ── Cache Warm-Up ────────────────────────────────────────────────────────────
// Called once after server starts. Hits internal API endpoints to populate
// Redis cache so first real user gets a fast cached response.
async function warmUpCache(): Promise<void> {
  const base = `http://localhost:${env.API_PORT}/api/v1`;
  const cities = ['Ahmedabad', 'Mumbai', 'Delhi', 'Bangalore', 'Chennai', 'Hyderabad', 'Kolkata', 'Pune'];

  logger.info('🔥 Warming up Redis cache...');

  const urls = [
    `${base}/movies/now-showing`,                // no-city fallback (also warms MongoDB cold start)
    ...cities.map((c) => `${base}/movies/now-showing?city=${encodeURIComponent(c)}`),
    `${base}/movies?sort=rating&order=desc&page=1&limit=12`,
  ];

  let warmed = 0;
  for (const url of urls) {
    try {
      await fetch(url, { signal: AbortSignal.timeout(10_000) });
      warmed++;
    } catch {
      // Non-fatal — cache warm-up is best-effort
    }
  }

  logger.info(`🔥 Cache warm-up complete: ${warmed}/${urls.length} endpoints warmed`);
}

// ── Graceful Shutdown ───────────────────────────────────────────────────────
async function shutdown(signal: string): Promise<void> {
  logger.info(`\n${signal} received. Shutting down gracefully...`);

  const { disconnectPostgres } = await import('./config/database.js');
  const { disconnectMongoDB } = await import('./config/mongodb.js');
  const { disconnectRedis } = await import('./config/redis.js');
  const { disconnectKafka } = await import('./config/kafka.js');

  stopOutboxRelay();
  await disconnectPostgres();
  await disconnectMongoDB();
  await disconnectRedis();
  await disconnectKafka();

  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// ── Launch ──────────────────────────────────────────────────────────────────
bootstrap();

export default app;
