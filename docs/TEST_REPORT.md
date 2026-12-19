# BookYourShow test report

**Date:** 2026-12-11
**Environment:** local Docker stack: Postgres, MongoDB, Redis, Kafka, MailHog, and the Java notification-service. The Express API and Next.js web app run in dev mode. Razorpay is in **test mode** (live keys are refused by the API).

## Latest run: 2026-12-16

After upgrading Next.js, Mongoose, Zod, Nodemailer and Vitest to versions without known vulnerabilities: API **75 / 75**, browser **11 / 11** (Razorpay test card and live LLM), typecheck and build clean. The rest of this page describes the 2026-12-11 run.

Later the same day the web app was redesigned (see the end of P4 in [COMPLETION_PLAN.md](COMPLETION_PLAN.md)) and its packages updated. Browser **11 / 11** again, against the production build (`npm run build && npm run start`). The tests changed only where the button label went from "Sign In" to "Sign in".

Finally the API moved to Prisma 7, Express 5 and ioredis 6, and the mailer to Spring Boot 4.2 and Java 25. API **75 / 75**, mailer **16 / 16**, and browser **11 / 11** with the new web app and the new API together.

**2026-12-17:** three sign-in problems fixed, each with a test that failed first (`tests/integration/auth.test.ts`): logging out now ends the session on the server, Google sign-in checks a `state` value, and signing in with Google removes the password from an account whose email was never verified. The showtime list also stopped at 50 shows and reported one page, which hid more than half of a Saturday; it now reports every page and the site loads them all (`tests/integration/showtimes.test.ts`). API **85 / 85**, browser **11 / 11**.

## Summary

| Suite | Command | Result |
|---|---|---|
| API unit + integration (vitest + supertest) | `cd apps/api && npx vitest run` | **65 / 65 pass** |
| Notification service (JUnit 5, Mockito, embedded Kafka) | `cd apps/notification-service && mvn test` (or the Maven Docker image) | **14 / 14 pass** |
| API smoke test (every public, user and admin endpoint) | scratch script | **0 failures** |
| Browser E2E (Playwright, real Chromium) | `cd apps/web && npm run test:e2e` | **8 / 8 pass** |
| Typecheck | `npx tsc --noEmit` in `apps/api` and `apps/web` | clean |
| Manual browser pass (admin panel, profile, chatbot) | built-in browser | pass, see below |

The tests use separate `<db>_test` databases in Postgres and MongoDB plus Redis DB 15, and refuse to run destructive steps against anything else (see the incident below).

## Catalogue matches TMDB (checked 2026-12-11)

The 20 movies on our home page are exactly the 20 in TMDB's *What's Popular → In Theaters* panel for India (themoviedb.org, read in a browser), and exactly the top 20 by popularity of `/movie/now_playing?region=IN`. The panel's display order changes between page loads, so only the set is compared. The sync now runs hourly in production (was every 6 h). It removes movies that leave the list and generates showtimes for new ones. The home page lists movies by TMDB popularity (it used to sort by rating).

## Deployment (phase P5)

Design and steps: [DEPLOYMENT.md](DEPLOYMENT.md). The production compose file was run end to end locally with locally built images; the results are listed at the end of that page. New tests:
- `bootstrap.test.ts` (4): fresh-database setup is idempotent, never touches existing data, never creates a default admin, never resets an admin password.
- `tmdb-retry.test.ts` (3): network errors and 5xx are retried, 404 is not, and the client gives up after 3 attempts.

## Event reliability (phase P2)

Design: [EVENTS.md](EVENTS.md). Covered by:
- **`tests/integration/outbox.test.ts`** (9 tests):
  - a rollback writes no event;
  - in-order publishing with the row id as the event id;
  - back-off instead of a hot loop;
  - direct-email fallback after 3 Kafka failures;
  - parking as FAILED after 10 attempts;
  - no-Kafka deployments;
  - token scrubbing;
  - hanging sends time out and the rest of the batch skips Kafka;
  - two concurrent relays never publish the same event.
- **Booking and payment tests** now also check that confirming (twice, or via checkout and webhook at once) writes exactly one ticket event, and that a refund writes one cancellation event carrying the refund id.
- **Java:**
  - consumer unit tests: duplicates skipped, SMTP errors propagate, missing recipient or bad JSON rejected;
  - email rendering test: refund details, escaped names, formatted date and amount;
  - **embedded-Kafka tests:** malformed JSON goes straight to `.DLT`, a transient SMTP failure is retried and then succeeds, a persistent failure lands in `.DLT` after 1 + 2 retries.

Live drills against the Docker stack:

| Drill | Result |
|---|---|
| Full browser E2E (sign-up, reset, pay, refund) | 8 / 8 pass; every event `SENT` via Kafka. The ticket and the refund email ("Refund started: … · BYS-1NEQ8U", refund `rfnd_…`) both come from the Java service |
| `docker stop bys-kafka`, then request a password reset | Email delivered directly by the API **after 5 s** (`delivered_via = direct`) |
| `docker start bys-kafka` | API reconnects by itself. The next reset goes via Kafka → Java |
| Publish `{oops not json` to `bys.user.signup` | Dead-lettered on the first try, with the exception in its headers |
| Publish the same event (same event id) twice | First handled, second logged as "Skipping duplicate event" |

## Frontend redesign (phase P4)

After the redesign every E2E spec was re-run against the new UI: **8 / 8 pass** (specs updated for the new layout: showtimes now sit on the movie page, and the chatbot test reads only links inside the assistant panel). One full run failed because the machine ran out of memory: the Next.js dev server (Turbopack) crashed with "memory allocation failed" and Chromium's GPU process could not start. After restarting the dev server, a serial run (`--workers=1`) passed. On this 16 GB machine, run the E2E suite with one worker.

## What the browser E2E covers (`apps/web/e2e/`)

1. **Sign up with OTP email.** Sign up, read the 6-digit code from MailHog, type it fast, and land signed in. Checks that the Java service sends the welcome email via Kafka.
2. **Login.** A wrong password is rejected and the right one works.
3. **Forgot or reset password.** Request a link, open it from the email, set a new password, and log in with it.
4. **Catalogue.** Every now-showing movie has bookable showtimes.
5. **Guest booking.** A guest picking a show is sent to sign in, then lands on the seat map with server-computed prices.
6. **Full purchase.**
   - Pick 2 seats and pay in the **real Razorpay test checkout** with test card 4100 2800 0000 1007, approving it on the bank simulator.
   - The booking becomes CONFIRMED, the payment CAPTURED, and the ticket email is sent by the Java service.
   - Cancel the booking. Razorpay issues a **test refund** (`rfnd_…`), the payment becomes REFUNDED, and the booking CANCELLED.

7. **Chatbot (live LLM).** Ask for tomorrow evening's shows of a movie. The answer must contain a booking link to a real show of that movie on that date, the quoted cheapest price must match the seat map, and an off-topic request must be refused.

## Chatbot rebuild (phase P3)

The assistant now answers from live data through tool calls (Groq `openai/gpt-oss-20b`). Questions checked by hand against the database:

| Question | Tools used | Result |
|---|---|---|
| What time is Ghost Soldier playing tomorrow evening? | get_showtimes | Correct show, price and booking link |
| How much is a recliner seat for that show, and how many are free? | get_seat_prices | ₹562.50 and 9 free: matches the seat map |
| What's showing tonight after 8 PM? | get_showtimes (all movies) | Correct list with links, offers to narrow down |
| Cheapest IMAX show this weekend? | get_showtimes (sort by price) | Correct Saturday/Sunday IMAX shows, cheapest first |
| Recommend a feel-good comedy, and in which formats? | search_movies | The 5 comedies showing, with their real formats |
| Which theaters have recliners? | list_theaters | All 5: correct |
| Show me my bookings (as a guest) | none | Asks the user to sign in |

Fixed while building it:
- Answers were cut off mid-link: the model's hidden reasoning counts toward the token cap. The cap is raised, and a cut-off answer says so.
- The bot claimed formats it had not been given. The search results now include formats, and the prompt allows only facts from tool results.
- Groq's free tier allows 8,000 tokens a minute. Tool results are trimmed (max 12 shows) and rate-limit errors are retried.

## Incident: dev movie catalogue wiped by a test (fixed, data restored)

While adding the chatbot tests, a test cleared the `movies` collection of the **dev** MongoDB. The test config pointed at `bookyourshow_test`, but `config/mongodb.ts` hard-coded `dbName: 'bookyourshow'`, which overrides the URI.
- **Restored** with the app's own TMDB sync. All 20 current movies are back, and every live showtime resolves to its movie. Postgres (showtimes, bookings) was not affected. Any manual admin edit to a movie description would have been lost.
- **Fixed:** the database now comes from the URI, unit-tested.
- **Guarded:** tests refuse destructive steps unless both Postgres and Mongo are `*_test` databases.
- **Related:** Docker Desktop crashed once from low memory. The API never reconnected to Mongo because it did not retry its first connection. It now retries with backoff.

## Bugs found and fixed during testing

| # | Area | Bug | Fix |
|---|---|---|---|
| 1 | Showtimes | Some movies had **no showtimes**: the generator gave every screen the same few movies | New planner covers every movie; booked showtimes are never moved |
| 2 | Showtimes page | Only the first 50 shows loaded, so whole days were missing (6 dates shown, not 7) | Fetches every page |
| 3 | Admin → Add Showtime | Button stayed disabled forever because the movie options used `m.id` (undefined) | Uses `_id`; validated form; 409 on a taken slot; rejects past times |
| 4 | Admin role change | A promoted user stayed a USER until their cache expired | Clears the profile cache and revokes refresh tokens |
| 5 | Password reset | No forgot or reset pages existed, and the email linked to a dead URL | New `/auth/forgot-password` and `/auth/reset-password` pages; link fixed; token no longer logged |
| 6 | Auth rate limit | 5 requests a minute, counting successful ones, locked out a normal signup | 20 a minute, counting failures only |
| 7 | OTP input | Fast typing or autofill dropped digits | Ref-based state, multi-digit spread, `autocomplete="one-time-code"` |
| 8 | Java notification-service | Every Kafka message failed (stale Docker image, manual-ack error) | Image rebuilt; welcome, reset and ticket emails confirmed |
| 9 | Chatbot (RAG) | Crashed at startup: `faiss.load_index` does not exist | `faiss.read_index`, and rebuilds from Mongo if the saved index is bad |
| 10 | Chatbot (RAG) | Groq **retired `llama-3.1-8b-instant`**, so every answer was a raw "model_not_found" error | Model set by `GROQ_MODEL` (default `openai/gpt-oss-20b`) |
| 11 | Chatbot (API) | RAG errors were streamed to the user, and `done` was sent twice | Falls back to Node Groq if RAG fails before answering; generic message mid-stream |
| 12 | Payments | Razorpay errors became a generic 500 | Clear 502 `PAYMENT_GATEWAY_ERROR`, and nothing is changed |
| 13 | Checkout | Customers had to retype their phone number | Phone is prefilled in Razorpay |
| 14 | Seat prices | ₹292.50 displayed as ₹293 | Exact rupee formatting |
| 15 | Footer | "API Health" was hard-coded to the dead Render URL | Uses `NEXT_PUBLIC_API_URL` |
| 16 | Seat pricing (money) | The server priced 16 recliner seats per row but the seat map shows 10, so the API would accept and charge for seats J11–J16 that don't exist | One shared row-width rule for the seat map and pricing; no existing booking was affected |
| 17 | Chat button | Covered by the Next.js dev badge (bottom-left) | Moved to bottom-right |
| 18 | My bookings | "Retry" after a load error cleared the error but never fetched again | Retry triggers a new fetch |
| 19 | Movie and showtimes pages | Any failed request (network error, 429) showed "movie not found" | Only a 404 means "not found"; other errors offer "Try again" |
| 20 | API rate limit | The global limit (100/min per IP) was easy to hit by browsing a few pages, since each page makes several calls; rejected requests were not logged | Global limit 300/min (auth, booking, payment and AI keep their own strict limits); request logging now runs before the limiter, so 429s show in the log |
| 21 | Events (Kafka) | Events were fire-and-forget: if Kafka was down or the send failed, the event (and its email) was lost. The confirm event was also published after the transaction, so a crash in between lost it | Transactional outbox with retries, lease, fallback and health metrics |
| 22 | Java consumer | `EmailService` caught every exception and the listeners acked failures, so an SMTP outage silently dropped emails | Exceptions propagate. Retries with back-off, then a dead-letter topic |
| 23 | Java consumer | `booking.cancelled` was ignored ("coming in M09"), so cancellation emails came only from the API | Cancellation and refund email in Java. The API sends it only as a fallback |
| 24 | Ticket email | The show date was printed as a raw ISO timestamp, and the seats were missing | Formatted date ("Fri, 11 Dec 2026"), seat list, Indian number format |
| 25 | Fallback emails (API) | The user's name and the movie title were put into HTML unescaped (HTML injection) | Values are HTML-escaped. The Java templates already escape via Thymeleaf |
| 26 | Password-reset email (Java) | The token was put into the link without URL encoding | URL-encoded, and never logged |
| 27 | API Docker image | Could not have started in production: it ran `tsx`, which is not installed in the production layer; `tsc … || true` hid type errors; migrations never ran | Compiled JS (`node dist/index.js`), type errors fail the build, the entrypoint runs `prisma migrate deploy`, built-in health check |
| 28 | Production data | The only seed script deletes all bookings and payments, and creates an admin with a password published in the repo | Idempotent startup bootstrap: theatres only on an empty database, admin only from `ADMIN_EMAIL`/`ADMIN_PASSWORD` |
| 29 | Kafka (dev and prod) | The broker wrote to `/tmp` inside the container, not the volume, so every recreate lost all topics and unconsumed events | `KAFKA_LOG_DIRS` on the volume; topics survive a recreate |
| 30 | Production compose | Deprecated `bitnami/kafka` image; nginx expected hand-made certificates; the VM compiled every image; the Java mailer got no SMTP settings (it would send to `localhost`); `SMTP_PASSWORD` vs the `SMTP_PASS` the code reads | Rewritten: GHCR multi-arch images, Caddy auto-HTTPS, mail settings passed through, one variable name, memory and log limits |
| 31 | Email sender | Hard-coded `noreply@bookyourshow.com`; Brevo rejects unverified senders | `SMTP_FROM_EMAIL` / `SMTP_FROM_NAME` |
| 32 | OTP email | Its own transport ignored `SMTP_HOST` in dev and always sent a login in prod; a failed send was logged as "OTP sent"; the cooldown then blocked "resend" | One shared mailer; failures are reported, the cooldown is lifted, and resend returns an error |
| 33 | TMDB sync | Only HTTP 429 was retried: a timeout or network error silently skipped that movie until the next sync (seen live: 13 of 20 stored) | Retries with back-off for timeouts, network errors and 5xx |
| 34 | Chatbot links | A link written as `book/<id>` or as a full URL of this site rendered as plain text (the chatbot E2E failed once on this) | Normalised to the internal path; other sites are still never linked |
| 35 | Web Docker image | Expected Next.js standalone output that was never enabled; the API URL was not passed at build time | `BUILD_STANDALONE=1` and a build argument (the web app is deployed on Vercel; the image is for self-hosting) |

Security and payment fixes from phase P1 are covered by the integration tests. They include server-side pricing, atomic seat holds, the `booked_seats` ledger against double sales, idempotent settlement, webhook signature checks and auto-refund.

## Known limitations (not fixed)

- **One Razorpay test payment can't be refunded.** Booking `BYS-85L36R` gets "invalid request sent" from Razorpay for *any* refund request, including a bare API call outside the app. Later payments refund fine, so this is on Razorpay's test side. The app now shows a clear error and keeps the booking intact.
- **The RAG service needs about 3 GB RAM.** This PC ran out of memory with everything running, so the live RAG answer path was verified up to Groq, and the Node fallback answered the chat. On the Oracle VM (24 GB) this is not an issue.
- **The refresh token is kept in localStorage.** Moving it to an httpOnly cookie is planned with P4/P5.
- **Google OAuth** needs real Google credentials; only the redirect was checked.
- **The chatbot has no eval set in CI yet,** and guest chat history isn't saved (signed-in users' history is).
