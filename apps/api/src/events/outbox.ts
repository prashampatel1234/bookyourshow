import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma } from '../config/database.js';
import { isKafkaConfigured, isKafkaConnected, reconnectKafkaIfNeeded, sendEvent } from '../config/kafka.js';
import { logger } from '../middleware/logger.js';
import { directHandlers } from './direct-delivery.js';
import type { TopicName } from './topics.js';

// ═══════════════════════════════════════════════════════════════════════════
// Transactional outbox
//
//   1. enqueueEvent(tx, …) writes the event in the SAME database transaction
//      as the change that caused it. Rolled back → no event; committed → the
//      event is durable even if Kafka is down.
//   2. The relay claims due rows with FOR UPDATE SKIP LOCKED (safe with several
//      API instances), publishes them to Kafka and marks them SENT.
//   3. Failures back off exponentially. After FALLBACK_AFTER failed attempts, or
//      when Kafka is not configured at all, events that have a direct handler
//      (the emails) are delivered from Node instead. After MAX_ATTEMPTS a row
//      is parked as FAILED for an operator to look at.
//
// Delivery is at-least-once; the Java consumer drops duplicates by event id.
// ═══════════════════════════════════════════════════════════════════════════

type Db = Prisma.TransactionClient | PrismaClient;

export const OUTBOX = {
  BATCH: 50,
  LEASE_SECONDS: 30, // a claimed row is invisible to other relays this long
  FALLBACK_AFTER: 3,
  MAX_ATTEMPTS: 10,
  MAX_BACKOFF_MS: 5 * 60_000,
  // kafkajs retries internally for ~20 s when the broker is gone; don't wait that long.
  // A send that times out may still land later: the consumer drops the duplicate.
  PUBLISH_TIMEOUT_MS: 5_000,
};

// Keys removed from a payload once it has been delivered (secrets at rest)
const SCRUB_AFTER_SEND = ['resetToken'];

export async function enqueueEvent(
  db: Db,
  topic: TopicName,
  key: string,
  payload: Record<string, unknown>,
): Promise<string> {
  const row = await db.outboxEvent.create({
    data: { topic, key, payload: payload as Prisma.InputJsonValue },
    select: { id: true },
  });
  return row.id;
}

export function backoffMs(attempts: number): number {
  return Math.min(1000 * 2 ** (attempts - 1), OUTBOX.MAX_BACKOFF_MS);
}

interface ClaimedRow {
  id: string;
  topic: string;
  key: string;
  payload: Record<string, unknown>;
  attempts: number;
  created_at: Date;
}

export interface RelayDeps {
  kafkaReady: () => boolean;
  kafkaConfigured: () => boolean;
  publish: (row: ClaimedRow) => Promise<void>;
  direct: Partial<Record<string, (payload: Record<string, unknown>) => Promise<void>>>;
  publishTimeoutMs?: number;
}

const defaultDeps: RelayDeps = {
  kafkaReady: isKafkaConnected,
  kafkaConfigured: isKafkaConfigured,
  publish: (r) => sendEvent(r.topic, r.key, r.id, r.created_at, r.payload),
  direct: directHandlers,
};

/** Process one batch of due events. Returns how many were delivered. */
export async function relayOnce(deps: RelayDeps = defaultDeps): Promise<number> {
  // UPDATE … RETURNING gives rows in no particular order, so sort them again:
  // events must be published oldest first (e.g. confirmed before cancelled).
  const rows = await prisma.$queryRaw<ClaimedRow[]>`
    WITH claimed AS (
      UPDATE outbox_events
         SET available_at = now() + make_interval(secs => ${OUTBOX.LEASE_SECONDS})
       WHERE id IN (
         SELECT id FROM outbox_events
          WHERE status = 'PENDING' AND available_at <= now()
          ORDER BY created_at
          LIMIT ${OUTBOX.BATCH}
          FOR UPDATE SKIP LOCKED)
      RETURNING id, topic, key, payload, attempts, created_at
    )
    SELECT * FROM claimed ORDER BY created_at`;

  let delivered = 0;
  // After one Kafka failure, the rest of this batch doesn't wait on the broker again
  let kafkaDown = false;
  const batchDeps: RelayDeps = {
    ...deps,
    kafkaReady: () => !kafkaDown && deps.kafkaReady(),
    publish: async (r) => {
      try {
        await withTimeout(deps.publish(r), deps.publishTimeoutMs ?? OUTBOX.PUBLISH_TIMEOUT_MS, 'Kafka publish timed out');
      } catch (err) {
        kafkaDown = true;
        throw err;
      }
    },
  };
  for (const row of rows) {
    const via = await deliver(row, batchDeps);
    if (via) {
      delivered++;
      await prisma.outboxEvent.update({
        where: { id: row.id },
        data: { status: 'SENT', sentAt: new Date(), deliveredVia: via, payload: scrub(row.payload) },
      });
    }
  }
  return delivered;
}

async function deliver(row: ClaimedRow, deps: RelayDeps): Promise<string | null> {
  const direct = deps.direct[row.topic];
  const attempts = row.attempts + 1;

  try {
    if (!deps.kafkaConfigured()) {
      // No broker in this deployment: emails go out directly, other events have no consumer
      if (direct) await direct(row.payload);
      return direct ? 'direct' : 'none';
    }
    if (deps.kafkaReady()) {
      try {
        await deps.publish(row);
        return 'kafka';
      } catch (err) {
        if (!direct || attempts < OUTBOX.FALLBACK_AFTER) throw err;
        logger.warn(`Outbox ${row.id} (${row.topic}): Kafka failed ${attempts}x, delivering directly`);
      }
    } else if (!direct || attempts < OUTBOX.FALLBACK_AFTER) {
      throw new Error('Kafka unavailable');
    }
    await direct!(row.payload);
    return 'direct';
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const failed = attempts >= OUTBOX.MAX_ATTEMPTS;
    await prisma.outboxEvent.update({
      where: { id: row.id },
      data: {
        attempts,
        lastError: message.slice(0, 500),
        status: failed ? 'FAILED' : 'PENDING',
        availableAt: new Date(Date.now() + backoffMs(attempts)),
      },
    });
    (failed ? logger.error : logger.warn)(
      `Outbox ${row.id} (${row.topic}) attempt ${attempts} failed${failed ? ', parked as FAILED' : ''}: ${message}`,
    );
    return null;
  }
}

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout;
  return Promise.race([
    p,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

function scrub(payload: Record<string, unknown>): Prisma.InputJsonValue {
  const copy = { ...payload };
  for (const k of SCRUB_AFTER_SEND) if (k in copy) copy[k] = '[delivered]';
  return copy as Prisma.InputJsonValue;
}

// ── Relay loop ──────────────────────────────────────────────────────────────
let timer: NodeJS.Timeout | null = null;
let running = false;
let rerun = false;

async function tick(): Promise<void> {
  if (running) {
    rerun = true;
    return;
  }
  running = true;
  try {
    // Reconnecting to a dead broker takes ~30 s: never make the relay wait for it
    void reconnectKafkaIfNeeded().catch(() => undefined);
    // Drain: keep going while full batches come back
    while ((await relayOnce()) === OUTBOX.BATCH);
  } catch (err) {
    logger.error(`Outbox relay error: ${String(err)}`);
  } finally {
    running = false;
    if (rerun) {
      rerun = false;
      setImmediate(() => void tick());
    }
  }
}

/** Wake the relay right after a commit instead of waiting for the next poll. */
export function nudgeOutbox(): void {
  if (timer) setImmediate(() => void tick());
}

export function startOutboxRelay(intervalMs = 1000): void {
  if (timer) return;
  timer = setInterval(() => void tick(), intervalMs);
  void tick();
  logger.info(`📤 Outbox relay started (every ${intervalMs} ms)`);
}

export function stopOutboxRelay(): void {
  if (timer) clearInterval(timer);
  timer = null;
}

export async function outboxStats(): Promise<{ pending: number; failed: number; oldestPendingSeconds: number | null }> {
  const [pending, failed, oldest] = await Promise.all([
    prisma.outboxEvent.count({ where: { status: 'PENDING' } }),
    prisma.outboxEvent.count({ where: { status: 'FAILED' } }),
    prisma.outboxEvent.findFirst({ where: { status: 'PENDING' }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
  ]);
  return {
    pending,
    failed,
    oldestPendingSeconds: oldest ? Math.round((Date.now() - oldest.createdAt.getTime()) / 1000) : null,
  };
}
