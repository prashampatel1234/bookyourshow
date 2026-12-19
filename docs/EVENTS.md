# Events: contract and delivery guarantees

The API publishes domain events to Kafka. The Java `notification-service` consumes them and sends the customer emails. This page covers what each event contains and how delivery is kept reliable.

```
 API request ──► Postgres transaction ─┬─► business tables (booking, payment, user)
                                       └─► outbox_events row          (same commit)
                                                 │
                          outbox relay (every 1 s, FOR UPDATE SKIP LOCKED)
                                                 │
                         ┌───────────── Kafka ok? ──────────────┐
                         ▼ yes                                   ▼ no (3 failed tries, or no Kafka configured)
                   topic bys.*                         email sent directly from the API
                         │
           notification-service (Spring Kafka)
             ├─ duplicate event id? → skip            (Redis, 7-day memory)
             ├─ send email ─ ok → commit offset, remember event id
             ├─ transient failure → retry 1 s, 2 s, 4 s, 8 s
             └─ still failing / malformed → <topic>.DLT (exception in headers), move on
```

## Guarantees

| Failure | What happens |
|---|---|
| The transaction rolls back | No event exists, so a cancelled change never sends an email |
| Kafka is down when a booking is confirmed | The event waits in `outbox_events`. The relay retries with back-off (1 s → 5 min), and after 3 failed tries the email goes out directly from the API (≈5 s in the drill below) |
| A Kafka send hangs | Times out after 5 s. The rest of that batch skips Kafka instead of waiting too |
| The API crashes after claiming an event | The claim is a 30 s lease. Another relay (or the restarted one) picks the event up again |
| Several API instances | `FOR UPDATE SKIP LOCKED` means each event is claimed by one relay |
| An event is delivered twice (at-least-once) | The consumer skips any event id it has already handled |
| SMTP is down | The consumer retries 4 times with back-off, then the event goes to the DLT. The offset only moves on after success or dead-lettering |
| Malformed JSON or a missing recipient | Not retried: straight to the DLT |
| An event fails 10 times in the outbox | Parked as `FAILED`. `/api/v1/health` reports the count under `outbox` |
| Production without Kafka | Email events are sent directly. Events nobody consumes are marked delivered (`delivered_via = none`) |

Secrets at rest: the password-reset token is replaced with `[delivered]` in the stored outbox row once the event has been delivered.

## Envelope

Every message is JSON with a `_meta` block. The outbox row id is the event id, and it is also sent in the `event-id` header.

```json
{
  "...": "event fields",
  "_meta": { "source": "bookyourshow-api", "eventId": "<uuid>", "timestamp": "<ISO-8601>", "schemaVersion": 1 }
}
```

The key is the booking id for booking and payment events, and the user id for user events, so all events about one booking stay in order on one partition.

## Topics

| Topic | Produced when | Consumer action |
|---|---|---|
| `bys.booking.confirmed` | Payment verified, seats claimed | Ticket email |
| `bys.booking.cancelled` | A confirmed booking is cancelled, or a late payment is auto-refunded | Cancellation or refund email |
| `bys.payment.verified` | First capture of a payment | Logged (consumed, no email) |
| `bys.payment.refunded` | Refund issued | Logged (consumed, no email) |
| `bys.user.signup` | Account created | Welcome email |
| `bys.user.password-reset` | Reset requested | Reset-link email |

Each topic has a `.DLT` twin, kept for 14 days.

### Booking fields (`booking.confirmed` and `booking.cancelled`)

| Field | Type | Notes |
|---|---|---|
| `bookingId` | string | `BYS-XXXXXX` |
| `userId`, `userEmail`, `userName` | string | |
| `movieTitle` | string | |
| `seats` | `{id, tier, price}[]` | |
| `totalAmount` | number | rupees |
| `showDate` | ISO string | The IST calendar day, stored at UTC midnight |
| `showTime` | string | `"09:00 PM"` |
| `screen`, `theater`, `city`, `address` | string | `address` may be null |

`booking.cancelled` adds three fields:
- `previousStatus`: `CONFIRMED`, or `PENDING`/`EXPIRED` for an auto-refund.
- `reason`: why the booking was cancelled.
- `refundId`: the Razorpay test-mode refund id, or null.

### Other events

| Topic | Fields |
|---|---|
| `bys.payment.verified` | `paymentId`, `bookingId`, `userId`, `amount`, `razorpayPaymentId` |
| `bys.payment.refunded` | `paymentId`, `bookingId`, `amount`, `refundId` |
| `bys.user.signup` | `userId`, `name`, `email` |
| `bys.user.password-reset` | `userId`, `email`, `name`, `resetToken` (link valid 1 hour) |

Producers live in `apps/api/src/events/producers.ts`, the relay in `apps/api/src/events/outbox.ts`, and the consumer in `apps/notification-service/.../consumer/NotificationConsumer.java`.

## Operating it

- **Backlog:** `GET /api/v1/health` returns `outbox.pending`, `outbox.failed` and `oldestPendingSeconds`.
- **Failed outbox rows:** `select * from outbox_events where status = 'FAILED'`. To retry, run `update outbox_events set status='PENDING', attempts=0, available_at=now() where id = '…'`.
- **Dead letters:** Kafka UI (http://localhost:8080) lists the `*.DLT` topics. Each record keeps the original key and value, plus `kafka_dlt-exception-*` headers that say why it failed.
