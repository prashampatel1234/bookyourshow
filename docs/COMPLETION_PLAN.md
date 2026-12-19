# BookYourShow: Audit & Completion Plan (2026-12-11)

## 1. Where things actually stand

### Folder / git situation
| Location | What it is | Verdict |
|---|---|---|
| `D:\Programming\projects` | Clone of `DevGami/projects`, 42 commits. Holds the **newest bookyourshow code** (matches GitHub, Oct 4). 9 commits behind origin (all heart-xai). Local changes: `apps/api/package-lock.json`, untracked `src/scripts/admin-resync-cli.ts` | **Canonical. Keep.** Pull origin. |
| `D:\Programming\bookyourshow` | Separate repo with its own unrelated 4-commit history, but `origin` points at `DevGami/projects`. Code is **older** than GitHub (Aug–Oct 3). Pushing from it would clobber the monorepo. | Only unique items: `showtime_pipeline.md` and `apps/web/.env.local` (different values), plus 4 JVM crash logs. Move those two, then delete the folder. |
| `D:\Minor Project\repo` | A 3rd clone of `DevGami/projects`, fully in sync with origin, nothing unique except `.pytest_cache`. | Delete. Work on heart-xai through `D:\Programming\projects\04-ai-ml\heart-xai`. |
| `movie-booking-project(-latestfix)` | The original college version | Leave as is. |

**So GitHub isn't missing your latest code.** GitHub is newer than the standalone folder. The confusion comes from having 3 checkouts of the same repo.

Secrets check: no `.env`, `rzp-key.csv` or private key was ever committed. Only `apps/web/.env.production` is committed, and it holds public keys (API URL, Razorpay key id, reCAPTCHA site key). The FAISS pickles are committed and should be dropped.

### Runtime status (tested today with local Docker)
- `tsc --noEmit` passes for both `apps/api` and `apps/web`.
- Local API: health OK (PG, Mongo, Redis, Kafka all connected), TMDB sync works, 548 showtimes generated, `/movies` OK, `/ai/chat` streams.
- **Production is down.** `bookyourshow-api.onrender.com` doesn't respond at all (90 s timeout, so it's not a cold start). The Render service is probably suspended or deleted, which means the Vercel frontend has no backend.
- Kafka in prod used Upstash Kafka, which Upstash shut down in 2025, so the prod event bus can't work.
- The Python RAG service and the Java notification service were never deployed. Render free (512 MB) can't run sentence-transformers + Spring Boot.
- No automated tests (0 test files), and the vault status docs stopped being updated in July.
- Razorpay is set up with **live** keys. A portfolio site should use test mode.

### Why the chatbot "doesn't work properly"
1. In prod, the API is down, so every chat fails.
2. `ai.controller.ts` hard-codes `RAG_SERVICE_URL = 'http://localhost:8001'`, so the Python RAG service is unreachable anywhere except your laptop. It always falls back to Node + Groq.
3. The fallback context is just a Mongo `$text` search with a top-8-by-rating fallback. It has no showtimes, prices, theatres or cities, so it can't answer "what's playing tonight in Ahmedabad under ₹300" and it invents details.
4. It can't act. There are no links or tool calls into "book this", and sessions are only kept for logged-in users.
5. Both services use different models (`openai/gpt-oss-20b` vs `llama-3.1-8b-instant`), and failures show up as raw provider error strings.

### Frontend
Next.js 16 / React 19 / Tailwind 4 / Framer Motion. It's a generic purple-dark glass theme with stock cards, and only ~100 lines of design tokens. It works, but nothing about it is memorable.

---

## 2. Target architecture

```
                 Vercel (free)                         Oracle Cloud Always Free VM (ARM, 2 OCPU / 12 GB)
            ┌──────────────────┐   HTTPS    ┌──────────────────────────────────────────────────────────────┐
 Browser ──►│ web  (Next.js 16)│──────────► │ Caddy (auto-TLS, free domain via DuckDNS/sslip.io)           │
            │ SSR + edge cache │            │   ├─► api  (Express 5 / TS)  ── booking, auth, payments      │
            └──────────────────┘            │   │     │  Prisma ─► Postgres ─┐                             │
                                            │   │     │  Mongoose ─► MongoDB │ (managed, see below)        │
                                            │   │     │  ioredis ─► Redis 8 (seat locks, cache, rate-limit) │
                                            │   │     └─ kafkajs ─► Kafka (KRaft, 1 node) ─┐               │
                                            │   │                                          ▼               │
                                            │   │                     notification-service (Spring Boot 4) │
                                            │   │                       → Brevo/Gmail SMTP emails          │
                                            │   └─► ai-service (FastAPI) – hybrid RAG + tool calling (Groq)│
                                            │         tools call api internally: showtimes, prices, seats  │
                                            └──────────────────────────────────────────────────────────────┘
 Managed free tiers: MongoDB Atlas M0 (movies, reviews, chat), Postgres on Neon or Supabase (users, bookings, payments).
 GitHub Actions: typecheck + tests → build images to GHCR → SSH deploy (docker compose pull && up -d).
```

**Hosting decision (all free):**
- **Web → Vercel.** Already in use, keep it.
- **Backend microservices → Oracle Cloud Always Free ARM VM**, running `docker-compose.prod.yml` (which already exists). This is the only free option that can run Kafka + Java + Python + Node together without sleeping. Sign-up needs a card for verification (it isn't charged), and you have to do that step yourself. ARM capacity is sometimes "out of capacity", so retry in a different availability domain.
- **Postgres → Neon free**, or keep Supabase. Supabase pauses free projects after 7 days of inactivity, so if you keep it, add a weekly GitHub Actions keep-alive ping.
- **Mongo → Atlas M0.** Keep it.
- **Redis + Kafka → on the VM.** This replaces Upstash Kafka, which is gone.
- **Fallback if Oracle sign-up fails:** API on Render/Koyeb free (it sleeps, so a cron pinger wakes it), Kafka feature-flagged off with an in-process event emitter, notification emails sent straight from the API, and the AI service merged into Node. Be honest about this trade-off in the README.

---

## 3. Phased plan, with model and effort per module

| # | Module | What gets done | Model / effort | Why |
|---|---|---|---|---|
| **P0** | Repo & folder cleanup | Pull canonical clone; move `showtime_pipeline.md` and `.env.local`; delete the two stray clones; commit the pending lock and script changes; delete junk (`scratch-fetch.js`, `query.cjs`, `test*.{mjs,ts,cjs}`, compiled `.js` next to `.ts`, one-off `*.cjs` scripts, FAISS pickles); fix `.gitignore` | Sonnet 5.5 · low | Mechanical git work, but deletions need care |
| **P1** | Backend hardening | Config by env (`RAG_SERVICE_URL`, prisma log level); Razorpay → test mode; seat-lock and booking race review (Redis `SET NX` + PG transaction + idempotency key); webhook-verified payments; booking expiry; consistent error envelope; **Vitest + Supertest** suites for auth/booking/payment; seed script that's deterministic | Opus 5.5 · high for seat lock / payments design, then Sonnet 5.5 · medium for tests and refactors | Concurrency and money paths are where a reviewer will dig |
| **P2** | Event-driven layer | Topic contract (`booking.confirmed`, `booking.cancelled`, `user.signup`, `password.reset`) with JSON schemas in `packages/shared-types`; transactional outbox in PG → Kafka; Spring Boot consumer with retries + DLQ; MailHog locally, Brevo free (300/day) in prod; Kafka UI in dev | Opus 5.5 · high (design) → Sonnet 5.5 · medium (impl) | The outbox + DLQ is the resume-worthy part of the "microservices" claim |
| **P3** | AI assistant rebuild | Single `ai-service` (FastAPI): hybrid retrieval (BM25 + `bge-small` via fastembed/ONNX, no torch) over movies; **tool calling** (`search_movies`, `get_showtimes(city,date,price)`, `get_seat_availability`, `start_booking` → deep link); guest sessions in Redis, user sessions in Mongo; SSE streaming; guardrails (stay on-topic, no invented showtimes); small eval set (20 Q&A) run in CI | Opus 5.5 · high | Agentic design + evals take judgment |
| **P4** | Frontend redesign | New design system ("cinema" identity: film-grain dark, warm marquee amber accent, editorial serif display type, motion tokens); hero with auto-playing TMDB trailer backdrop, scroll-driven poster rails, **interactive 3D-ish seat map** (perspective screen, hover price, live lock indicators via SSE), animated checkout + ticket with QR, command-palette search (⌘K), chatbot as a docked "concierge" panel that renders movie / showtime cards from tool results; skeletons, a11y, Lighthouse ≥ 90 | Opus 5.5 · high for design system + home/movie/seat pages; Sonnet 5.5 · medium for the remaining pages (auth, profile, admin) | Design taste is the bottleneck, the rest is mechanical |
| **P5** | Deployment & CI/CD | Oracle VM bootstrap script, `docker-compose.prod.yml` updated for ARM images + Caddy, GHCR multi-arch builds, GitHub Actions deploy, Vercel env vars, health checks, uptime monitor (UptimeRobot free), nightly `pg_dump` to repo artifact | Sonnet 5.5 · high | Many moving parts, little creative design |
| **P6** | Observability & docs | Structured logs + request IDs across services, `/metrics` endpoint, README rewrite with architecture diagram, GIF demo, ADRs; refresh `vault/` status; resume bullet points | Sonnet 5.5 · medium; Haiku 5.5 · low for doc cleanup | |
| **P7** | Final review | `/code-review high` + `/security-review` on the full branch, k6 load test of the seat-lock path (100 concurrent users on one seat → exactly 1 winner) | Opus 5.5 · high | Gives you a number to quote in interviews |

**P5 status (2026-12-11): built and verified locally; going live needs your accounts.** See [DEPLOYMENT.md](DEPLOYMENT.md):
- **Hosting:** web on Vercel; everything else on one Oracle Always Free A1 VM behind Caddy (auto-HTTPS; `sslip.io` works when there is no domain).
- **CI:** GitHub Actions runs API tests against real databases, the web build, Java tests with embedded Kafka, and compose validation.
- **Images:** native amd64 + arm64 builds pushed to GHCR.
- **Deploy:** an SSH rollout pinned to the commit SHA, then a smoke test.
- **VM scripts:** bootstrap, deploy, backup and restore (nightly backups, kept 7 days on the VM).
- **Operations:** health checks, an UptimeRobot recipe, and an idempotent production bootstrap.

Not automated, because each needs a person with the account: creating the Oracle VM, the GitHub secrets, the Vercel project, Brevo, and the Razorpay webhook URL.

**P2 status (2026-12-11): done.** See [EVENTS.md](EVENTS.md):
- **API:** a transactional outbox in Postgres, relayed to Kafka with `SKIP LOCKED`, back-off, a 5 s publish timeout and a direct-email fallback; the backlog is shown in `/health`.
- **Java:**
  - Spring Kafka `DefaultErrorHandler` with exponential retries and per-topic `.DLT` dead-letter topics;
  - Redis-backed idempotency on the event id;
  - the cancellation and refund email;
  - rebranded templates.
- **Not done from the original scope:**
  - JSON Schemas in `packages/shared-types` (the contract is documented in EVENTS.md and mirrored by the Java DTOs);
  - Brevo for production email (that belongs with deployment, P5).

**P3 status (2026-12-11): done, with one design change.** Tool calling runs in the Node API (`apps/api/src/services/chat/`), not in Python. The tools need Postgres, Redis and the server pricing code, which already live there, and the chatbot must not depend on a ~3 GB Python process. The FastAPI RAG service keeps a focused role: hybrid FAISS + BM25 search behind `POST /search`, used by the `search_movies` tool when it is running (Mongo keyword search otherwise). Tools: `search_movies`, `get_showtimes` (any movie, date range, after/before, format, price sort), `get_seat_prices`, `list_theaters`, `get_my_bookings` (signed-in only). Still open from the original P3 scope: guest sessions in Redis, and an eval set that runs in CI.

**P4 status (2026-12-11): done.** Design idea: "a ticket in a dark theatre". Warm near-black surfaces, ember for actions, marquee amber for prices and selection; Big Shoulders display type, Geist body, Geist Mono for ticket details; perforation, screen glow and film grain as recurring details. Built:
- **Home:** hero with crossfading backdrops and a poster selector; a title marquee; an "ask" prompt; a "starting soon" rail of the next shows.
- **Movie page:** showtimes picker with day, format and time filters.
- **Seat map:** curved screen and aisles, with the hold countdown in a ticket-stub checkout.
- **Booking page:** an e-ticket with a QR stub and a VOID stamp for cancelled or expired bookings.
- **"My tickets":** grouped into Upcoming and Past.
- **Sign-in pages:** split layout with a drifting poster wall.
- **⌘K command palette:** movies, links, and questions for the assistant.
- **Restyles:** the chat panel, profile and admin.

Not done from the original scope: the auto-playing trailer backdrop (the trailer opens in an overlay instead), live seat-lock updates over SSE, and a Lighthouse audit.

**P4 second redesign (2026-12-16): done.** It replaces the look described above. Design idea: the foyer and the auditorium. Browsing happens in a lit foyer (mint wall, oxblood letter boards, ticket-yellow accent, colour read from each film's poster); the house lights go down only on the seat map. Big Shoulders stays for lettering, Libre Franklin replaces Geist and Geist Mono. New:
- **Home:** a timetable board with a draggable marker replaces the rotating hero, the title marquee and the "starting soon" rail.
- **Seat map:** curved rows, seats coloured by tier, arrow-key movement, a 3D preview of the screen from each seat, and a bottom bar on phones.
- **Tickets:** perforated stub with a QR code, on the paper colour of the seat tier, with a print layout.
- **Everything else:** sign-in, profile, search, the assistant ("Box office"), admin, error pages, page titles, favicon and share image.

**Order:** P0 → P1 → (P2 ∥ P3 ∥ P4 in parallel sessions, since they touch separate apps) → P5 → P6 → P7.

**What only you can do:** Oracle Cloud sign-up (card verification), Razorpay test keys, Brevo/Gmail SMTP app password, a Groq key if the current one expires, Vercel/Neon account clicks, and the DuckDNS subdomain.
