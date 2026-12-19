import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';

import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { logger } from './middleware/logger.js';

// Routes
import healthRoutes from './routes/health.routes.js';
import authRoutes from './routes/auth.routes.js';
import movieRoutes from './routes/movie.routes.js';
import theaterRoutes from './routes/theater.routes.js';
import showtimeRoutes from './routes/showtime.routes.js';
import bookingRoutes from './routes/booking.routes.js';
import paymentRoutes from './routes/payment.routes.js';
import { razorpayWebhookHandler } from './controllers/payment.controller.js';
import adminRoutes from './routes/admin.routes.js';
import aiRoutes from './routes/ai.routes.js';

// ── Express App ─────────────────────────────────────────────────────────────
const app = express();

// Behind Render / Caddy / Vercel proxies: trust the first hop so rate limits see real client IPs
if (env.NODE_ENV === 'production') app.set('trust proxy', 1);

// ── Security Middleware ────────────────────────────────────────────────────────────
app.use(helmet({
  // Allow cross-origin image loading (TMDB posters)
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  // Strict referrer in prod, relaxed in dev
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  // Prevent clickjacking
  frameguard: { action: 'deny' },
  // Disable MIME sniffing
  noSniff: true,
  // XSS filter for older browsers
  xssFilter: true,
  // HSTS — only in production (not localhost)
  hsts: env.NODE_ENV === 'production'
    ? { maxAge: 31536000, includeSubDomains: true, preload: true }
    : false,
  // Content Security Policy
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: [
        "'self'",
        // reCAPTCHA v3
        'https://www.google.com',
        'https://www.gstatic.com',
      ],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'https://image.tmdb.org', 'https://lh3.googleusercontent.com'],
      connectSrc: ["'self'", env.FRONTEND_URL],
      frameSrc: [
        // reCAPTCHA iframe
        'https://www.google.com',
        'https://recaptcha.google.com',
      ],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
    },
  },
}));

// Additional headers not covered by helmet
app.use((_req, res, next) => {
  // Disable browser features we don't need
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
  );
  // Prevent caching of sensitive API responses
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// Build allowed CORS origins based on environment
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, Postman)
    if (!origin) return callback(null, true);
    
    // Check exact matches
    if (origin === env.FRONTEND_URL || origin === 'http://localhost:3000' || origin === 'http://127.0.0.1:3000') {
      return callback(null, true);
    }

    // Allow this project's own Vercel deployments. Anyone can register another
    // bookyourshow*.vercel.app, so only the exact address and this account's suffix count.
    if (/^https:\/\/bookyourshow(-pi|(-[a-z0-9-]+)?-dev-gami-s-projects)\.vercel\.app$/.test(origin)) {
      return callback(null, true);
    }

    logger.warn(`CORS blocked origin: ${origin}`);
    callback(new Error(`CORS: origin ${origin} not allowed`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-recaptcha-token', 'X-Requested-With'],
  exposedHeaders: ['X-Session-Id'],
}));


// ── Rate Limiting ───────────────────────────────────────────────────────────
const globalLimiter = rateLimit({
  skip: () => process.env.NODE_ENV === 'test',
  windowMs: 60 * 1000,     // 1 minute
  // Reads are cheap and cached; auth, booking, payment and AI routes keep their own strict limits
  max: 300,                // 300 requests per minute per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'RATE_LIMIT', message: 'Too many requests. Please try again later.' },
  },
});

// Log before rate limiting so rejected (429) requests are visible too
app.use(morgan('dev', {
  skip: () => env.NODE_ENV === 'test',
  stream: { write: (message: string) => logger.info(message.trim()) },
}));
app.use(globalLimiter);

// ── Razorpay Webhook (raw body needed for HMAC; registered before JSON parser)
app.post(
  '/api/v1/payments/webhook',
  express.raw({ type: 'application/json', limit: '1mb' }),
  razorpayWebhookHandler,
);

// ── Body Parsing ────────────────────────────────────────────────────────────
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());

// ── HTTP Logging ────────────────────────────────────────────────────────────



// ── Booking Rate Limiter — prevent seat hoarding bots ───────────────────────
const bookingLimiter = rateLimit({
  // Opening or refreshing tickets holds no seats; the global limit still covers it
  skip: (req) => req.method === 'GET' || process.env.NODE_ENV === 'test',
  windowMs: 60 * 1000,
  max: 10,               // 10 booking attempts per minute per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'BOOKING_RATE_LIMIT', message: 'Too many booking requests. Please slow down.' },
  },
});

// ── Payment Rate Limiter ────────────────────────────────────────────────────
const paymentLimiter = rateLimit({
  skip: () => process.env.NODE_ENV === 'test',
  windowMs: 60 * 1000,
  max: 15,               // 15 payment requests per minute per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'PAYMENT_RATE_LIMIT', message: 'Too many payment requests. Please slow down.' },
  },
});

// ── API Routes ──────────────────────────────────────────────────────────────
app.use('/api/v1/health', healthRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/movies', movieRoutes);
app.use('/api/v1/theaters', theaterRoutes);
app.use('/api/v1/showtimes', showtimeRoutes);
app.use('/api/v1/bookings', bookingLimiter, bookingRoutes);
app.use('/api/v1/payments', paymentLimiter, paymentRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1/ai', aiRoutes);


// ── Error Handling ──────────────────────────────────────────────────────────
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
