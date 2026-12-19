import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'dotenv';

// Test configuration derived from apps/api/.env, pointed at isolated stores:
//   Postgres and Mongo → <db>_test databases, Redis → logical DB 15.
// Every value can be overridden with TEST_DATABASE_URL / TEST_REDIS_URL / TEST_MONGODB_URI (CI).
export function testEnv(): Record<string, string> {
  const envFile = path.resolve(__dirname, '../../.env');
  const base = fs.existsSync(envFile) ? parse(fs.readFileSync(envFile)) : {};

  const dbUrl = process.env.TEST_DATABASE_URL ?? withDatabase(base.DATABASE_URL ?? '', (db) => `${db}_test`);
  const redisUrl = process.env.TEST_REDIS_URL ?? withDatabase(base.REDIS_URL ?? 'redis://localhost:6379', () => '15');

  return {
    NODE_ENV: 'test',
    DATABASE_URL: dbUrl,
    DIRECT_URL: dbUrl,
    REDIS_URL: redisUrl,
    MONGODB_URI:
      process.env.TEST_MONGODB_URI ??
      withDatabase(base.MONGODB_URI ?? 'mongodb://localhost:27017/bookyourshow', (db) => `${db}_test`),
    JWT_ACCESS_SECRET: 'test-access-secret-0123456789',
    JWT_REFRESH_SECRET: 'test-refresh-secret-0123456789',
    RAZORPAY_KEY_ID: 'rzp_test_dummykey',
    RAZORPAY_KEY_SECRET: 'test_key_secret',
    RAZORPAY_WEBHOOK_SECRET: 'test_webhook_secret',
    KAFKA_BROKERS: 'localhost:9092',
    LOG_PRISMA_QUERIES: 'false',
  };
}

function withDatabase(url: string, name: (current: string) => string): string {
  if (!url) throw new Error('DATABASE_URL / REDIS_URL missing: set them in apps/api/.env or TEST_* env vars');
  const u = new URL(url);
  const current = u.pathname.replace(/^\//, '') || 'postgres';
  u.pathname = `/${name(current)}`;
  return u.toString();
}
