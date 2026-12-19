import { Kafka, Producer, logLevel } from 'kafkajs';
import { env } from './env.js';
import { logger } from '../middleware/logger.js';

// ═══════════════════════════════════════════════════════════════════════════
// Kafka Client (KafkaJS)
// ═══════════════════════════════════════════════════════════════════════════
const kafkaConfig: any = {
  clientId: 'bookyourshow-api',
  brokers: env.KAFKA_BROKERS.split(','),
  logLevel: logLevel.WARN,
  retry: {
    initialRetryTime: 300,
    retries: 5,
  },
};

// Enable SASL and SSL if credentials are provided (e.g. Upstash Kafka)
if (env.KAFKA_SASL_USERNAME && env.KAFKA_SASL_PASSWORD) {
  kafkaConfig.ssl = true;
  kafkaConfig.sasl = {
    mechanism: 'scram-sha-256',
    username: env.KAFKA_SASL_USERNAME,
    password: env.KAFKA_SASL_PASSWORD,
  };
}

const kafka = new Kafka(kafkaConfig);

// ── Producer Singleton ──────────────────────────────────────────────────────
let producer: Producer | null = null;
let isConnected = false;

export async function connectKafka(): Promise<void> {
  // Gracefully skip Kafka in production if it hasn't been configured yet
  if (!isKafkaConfigured()) {
    logger.warn('⚠️ Kafka not configured for production (using localhost default) — skipping connection to prevent crash loops');
    return;
  }

  try {
    producer = kafka.producer({
      allowAutoTopicCreation: true,
      transactionTimeout: 30_000,
    });

    producer.on(producer.events.DISCONNECT, () => {
      isConnected = false;
    });
    await producer.connect();
    isConnected = true;
    logger.info('✅ Kafka connected');
  } catch (error) {
    logger.error('❌ Kafka connection failed:', error);
    // Don't throw: Kafka is not critical for API startup. Events wait in the
    // outbox (or go out directly) until Kafka is back.
    isConnected = false;
  }
}

export async function disconnectKafka(): Promise<void> {
  if (producer) {
    await producer.disconnect();
    isConnected = false;
    logger.info('🔌 Kafka disconnected');
  }
}

// Called by the outbox relay: if the broker was down at startup (or dropped),
// try again, at most every 30 s.
let lastReconnect = 0;
let reconnecting = false;
export async function reconnectKafkaIfNeeded(): Promise<void> {
  if (isConnected || reconnecting || !isKafkaConfigured() || Date.now() - lastReconnect < 30_000) return;
  reconnecting = true;
  lastReconnect = Date.now();
  try {
    if (producer) await producer.disconnect().catch(() => undefined);
    await connectKafka();
  } finally {
    reconnecting = false;
  }
}

// ── Health Check ────────────────────────────────────────────────────────────
export function isKafkaConnected(): boolean {
  return isConnected;
}

// True when this deployment is meant to use Kafka at all. Without it, the
// outbox relay delivers events directly (see src/events/outbox.ts).
export function isKafkaConfigured(): boolean {
  return !(env.NODE_ENV === 'production' && env.KAFKA_BROKERS === 'localhost:9092' && !env.KAFKA_SASL_USERNAME);
}

// ── Send one outbox event ───────────────────────────────────────────────────
// Throws on failure so the outbox relay can retry. The outbox row id is the
// event id: consumers use it to drop duplicates (delivery is at-least-once).
export async function sendEvent(
  topic: string,
  key: string,
  eventId: string,
  createdAt: Date,
  payload: Record<string, unknown>,
): Promise<void> {
  if (!producer || !isConnected) throw new Error('Kafka producer not connected');
  await producer.send({
    topic,
    acks: -1, // wait for all in-sync replicas
    messages: [
      {
        key,
        value: JSON.stringify({
          ...payload,
          _meta: { source: 'bookyourshow-api', eventId, timestamp: createdAt.toISOString(), schemaVersion: 1 },
        }),
        headers: {
          'content-type': Buffer.from('application/json'),
          'event-id': Buffer.from(eventId),
        },
      },
    ],
  });
}

export { kafka };
