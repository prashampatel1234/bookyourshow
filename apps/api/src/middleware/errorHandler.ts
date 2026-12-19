import { Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import { logger } from './logger.js';
import { env } from '../config/env.js';

// ── Error Response Type ─────────────────────────────────────────────────────
interface ApiError extends Error {
  statusCode?: number;
  code?: string;
  details?: Record<string, unknown>;
}

// Database refusals that are the caller's problem, not a server fault
function fromDatabase(err: ApiError): ApiError {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError)) return err;
  if (err.code === 'P2003') {
    return new AppError('This is still in use by other records (such as showtimes or bookings), so it cannot be deleted.', 409, 'IN_USE');
  }
  if (err.code === 'P2025') return new AppError('This no longer exists.', 404, 'NOT_FOUND');
  return err;
}

// ── Global Error Handler ────────────────────────────────────────────────────
export function errorHandler(
  error: ApiError,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const err = fromDatabase(error);
  const statusCode = err.statusCode || 500;
  const code = err.code || 'INTERNAL_ERROR';
  const rawMessage = err.message || 'Something went wrong on the server.';
  // Don't leak internals (SQL, stack details) for unexpected errors in production
  const message =
    statusCode >= 500 && !(err instanceof AppError) && env.NODE_ENV === 'production'
      ? 'Something went wrong on the server.'
      : rawMessage;

  // Log the error
  if (statusCode >= 500) {
    logger.error(`[${code}] ${rawMessage}`, {
      stack: err.stack,
      statusCode,
    });
  } else {
    logger.warn(`[${code}] ${message}`, { statusCode });
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      ...(err.details ? { details: err.details } : {}),
      // Only include stack trace in development
      ...(env.NODE_ENV === 'development' && { stack: err.stack }),
    },
  });
}

// ── 404 Not Found Handler ───────────────────────────────────────────────────
export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} not found`,
    },
  });
}

// ── Custom Error Class ──────────────────────────────────────────────────────
export class AppError extends Error {
  statusCode: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(message: string, statusCode: number, code?: string, details?: Record<string, unknown>) {
    super(message);
    this.statusCode = statusCode;
    this.code = code || 'APP_ERROR';
    if (details) this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }
}
