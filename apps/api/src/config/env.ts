import { z } from 'zod';
import 'dotenv/config';

// ── Environment Schema ──────────────────────────────────────────────────────
const envSchema = z.object({
  // Server
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  API_PORT: z.coerce.number().default(5000),
  API_URL: z.string().url().default('http://localhost:5000'),
  FRONTEND_URL: z.string().url().default('http://localhost:3000'),

  // PostgreSQL
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  // MongoDB
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),

  // Redis
  REDIS_URL: z.string().min(1, 'REDIS_URL is required'),

  // JWT
  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 chars'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 chars'),
  JWT_ACCESS_EXPIRY: z.string().default('15m'),
  JWT_REFRESH_EXPIRY: z.string().default('7d'),

  // TMDB (optional for M01, required for M03)
  TMDB_API_KEY: z.string().optional(),
  TMDB_BASE_URL: z.string().url().default('https://api.themoviedb.org/3'),

  // Razorpay (optional for M01, required for M11)
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),

  // Booking
  SEAT_HOLD_TTL_SECONDS: z.coerce.number().int().min(30).default(300),
  // Extra hold time granted once a payment order exists (checkout in progress)
  PAYMENT_HOLD_TTL_SECONDS: z.coerce.number().int().min(60).default(600),

  // AI / RAG microservice
  RAG_SERVICE_URL: z.string().url().default('http://localhost:8001'),

  // Logging
  LOG_PRISMA_QUERIES: z.enum(['true', 'false']).default('false'),

  // Groq (optional for M01, required for M10)
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().default('openai/gpt-oss-20b'), // Groq retires models: keep it configurable

  // Google OAuth (optional)
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),

  // SMTP (for OTP emails — MailHog in dev)
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM_EMAIL: z.string().default('noreply@bookyourshow.dev'),
  SMTP_FROM_NAME: z.string().default('BookYourShow'),

  // Kafka (optional for M01, required for M06)
  KAFKA_BROKERS: z.string().default('localhost:9092'),
  KAFKA_SASL_USERNAME: z.string().optional(),
  KAFKA_SASL_PASSWORD: z.string().optional(),

  // reCAPTCHA v3 (optional — if not set, captcha verification is skipped)
  RECAPTCHA_SECRET_KEY: z.string().optional(),
  RECAPTCHA_SITE_KEY: z.string().optional(),
});

// ── Parse & Validate ────────────────────────────────────────────────────────
const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment variables:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export type Env = z.infer<typeof envSchema>;
