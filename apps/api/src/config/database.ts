import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { env } from './env.js';

// ── Prisma Client Singleton ─────────────────────────────────────────────────
// Prevents multiple instances during hot-reload in development

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: env.LOG_PRISMA_QUERIES === 'true' ? ['query', 'warn', 'error'] : ['warn', 'error'],
    adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
  });

if (env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

// ── Connection Test ─────────────────────────────────────────────────────────
export async function connectPostgres(): Promise<void> {
  try {
    await prisma.$connect();
    console.log('✅ PostgreSQL connected');
  } catch (error) {
    console.error('❌ PostgreSQL connection failed:', error);
    throw error;
  }
}

export async function disconnectPostgres(): Promise<void> {
  await prisma.$disconnect();
  console.log('🔌 PostgreSQL disconnected');
}
