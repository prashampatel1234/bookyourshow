import { config } from 'dotenv';
import { prisma } from '../config/database.js';
import { redis } from '../config/redis.js';
import { Movie } from '../models/mongo/Movie.js';
import mongoose from 'mongoose';
import { generateShowtimesForDates, getVisibleDates } from '../services/showtime-generator.service.js';

config(); // Load environment variables

async function run() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI as string);
    console.log('Connected.');

    const movies = await Movie.find({ status: 'now_showing', isActive: true }).select('tmdbId').lean();
    const validTmdbIds = movies.map(m => m.tmdbId);

    if (validTmdbIds.length === 0) {
      console.log('No active movies in MongoDB');
      process.exit(1);
    }

    const visibleDates = getVisibleDates();

    console.log(`💣 FORCE mode: deleting ALL unbooked showtimes for ${visibleDates.length} dates`);
    
    const result = await prisma.showtime.deleteMany({
      where: {
        showDate: { in: visibleDates.map(d => new Date(d)) },
        bookings: { none: {} },
      },
    });
    
    console.log(`🗑️ Force-deleted ${result.count} showtimes`);

    const cacheKeys = await redis.keys('bys:showtimes:list:*');
    if (cacheKeys.length > 0) {
      await redis.del(...cacheKeys);
      console.log(`🗑️ Invalidated ${cacheKeys.length} Redis cache keys`);
    }

    console.log('Generating fresh showtimes...');
    await generateShowtimesForDates(visibleDates);
    
    console.log('✅ Done!');
    process.exit(0);
  } catch (e) {
    console.error(e);
    process.exit(1);
  }
}

run();
