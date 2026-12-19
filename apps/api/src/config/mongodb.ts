import mongoose from 'mongoose';
import { env } from './env.js';

const DEFAULT_DB = 'bookyourshow';
const MAX_ATTEMPTS = 10;

/**
 * The database comes from the URI path (…/bookyourshow, …/bookyourshow_test).
 * It used to be hard-coded with `dbName`, which silently overrode the URI, so
 * tests aimed at a *_test database actually ran against the dev data.
 */
export function mongoDbName(uri: string = env.MONGODB_URI): string {
  try {
    const name = new URL(uri).pathname.replace(/^\//, '');
    return name || DEFAULT_DB;
  } catch {
    return DEFAULT_DB;
  }
}

// ── MongoDB Connection ──────────────────────────────────────────────────────
// Retries with backoff: after a Docker/Atlas restart the API used to stay
// disconnected from Mongo until someone restarted it by hand.
export async function connectMongoDB(): Promise<void> {
  const dbName = mongoDbName();
  for (let attempt = 1; ; attempt++) {
    try {
      await mongoose.connect(env.MONGODB_URI, {
        dbName,
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: 45000,
      });
      break;
    } catch (error) {
      if (attempt >= MAX_ATTEMPTS) {
        console.error(`❌ MongoDB connection failed after ${attempt} attempts:`, error);
        throw error;
      }
      const delay = Math.min(1000 * 2 ** (attempt - 1), 15_000);
      console.warn(`⚠️ MongoDB not reachable (attempt ${attempt}/${MAX_ATTEMPTS}), retrying in ${delay / 1000}s`);
      await new Promise((r) => setTimeout(r, delay));
    }
  }

  console.log(`✅ MongoDB connected (${dbName})`);

  mongoose.connection.on('error', (error) => {
    console.error('❌ MongoDB connection error:', error);
  });
  mongoose.connection.on('disconnected', () => {
    console.warn('⚠️ MongoDB disconnected (driver will reconnect)');
  });
}

export async function disconnectMongoDB(): Promise<void> {
  await mongoose.disconnect();
  console.log('🔌 MongoDB disconnected');
}

export { mongoose };
