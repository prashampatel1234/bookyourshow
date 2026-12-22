# BookYourShow

A movie ticket booking platform: live film listings, a real-time seat map, checkout and refunds, emailed tickets, and an assistant that answers from live showtimes.

![Next.js](https://img.shields.io/badge/Next.js_16-000000?logo=nextdotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express_5-000000?logo=express&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Spring Boot](https://img.shields.io/badge/Spring_Boot_4-6DB33F?logo=springboot&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL_17-4169E1?logo=postgresql&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB_8-47A248?logo=mongodb&logoColor=white)
![Redis](https://img.shields.io/badge/Redis_8-DC382D?logo=redis&logoColor=white)
![Kafka](https://img.shields.io/badge/Apache_Kafka-231F20?logo=apachekafka&logoColor=white)
[![deploy](https://github.com/DevGami/bookyourshow/actions/workflows/deploy.yml/badge.svg)](https://github.com/DevGami/bookyourshow/actions/workflows/deploy.yml)

**Web app:** [bookyourshow-pi.vercel.app](https://bookyourshow-pi.vercel.app). The backend runs on a student-credit server that is normally switched off, so listings don't load on the live site until it is turned on. To see everything working, run it locally.

**Demo data:** film details are real, but the showtimes, some already-sold seats, and the ratings of films TMDB hasn't rated yet are generated.

**No real money:** payments use Razorpay's **test mode**. The API refuses live keys.

![The home page: a timetable board, the films on at the marked time, and the assistant answering with prices and booking links](docs/chatbot-showtimes.png)

![The seat map: curved rows coloured by price, two seats picked, and a preview of the screen from seat F11](docs/seat-map.png)

## Features

- **Live catalogue.** Films come from TMDB's "now playing" list for India, refreshed on a schedule, with generated showtimes for demo theaters in Ahmedabad.
- **What can I catch tonight?** The home page opens on a timetable of the day. Drag the marker, or use the arrow keys, to the time you are free: it lists the films starting around then, when each lets out, and links straight to the seat map.
- **Seat map with holds.** Curved rows coloured by price, and a small 3D preview of the screen from the seat you point at. Pressing Pay reserves the seats while you check out, and other shoppers see them as held. The map works with the arrow keys and on a phone.
- **Tickets.** Each booking is a ticket with a perforated stub and a QR code, on the paper colour of its seat tier. It prints on its own.
- **Checkout and refunds.** Razorpay test checkout, cancellation with a refund before the show starts, and an automatic refund if a late payment arrives after the seats were sold.
- **Tickets by email.** Confirmations and cancellations are sent by a separate Java service that listens to Kafka.
- **Assistant.** Ask at the box office: it looks up films, showtimes, prices and free seats with read-only tools, and links straight to the seat map.
- **Accounts and admin.** Email codes, Google sign-in, password reset, and an admin area for films, showtimes, bookings and users.

## Architecture

```mermaid
flowchart LR
    B([Browser]) --> W[Next.js web]
    W --> A[Express API]
    A --> PG[(PostgreSQL<br/>users, bookings, payments)]
    A --> M[(MongoDB<br/>films, chat history)]
    A --> R[(Redis<br/>seat holds, cache, limits)]
    A --> RZ[Razorpay test mode]
    A --> G[Groq LLM]
    A --> RAG[FastAPI search<br/>FAISS + BM25]
    RAG --> M
    PG -- outbox relay --> K{{Kafka}}
    K --> N[Spring Boot mailer]
    N --> E[/Email/]
```

### The parts worth reading

- **A seat can't be sold twice.** Holds live in Redis and are taken by one atomic Lua script. Redis is not trusted for the sale itself: `booked_seats` has a primary key of `(showtime_id, seat_id)`, so PostgreSQL rejects a second sale even if every hold is lost. See [`seat-lock.service.ts`](apps/api/src/services/seat-lock.service.ts) and [`booking.service.ts`](apps/api/src/services/booking.service.ts).
- **A payment counts once.** The browser callback and Razorpay's webhook can arrive in any order, or together. Both go through one function that is safe to repeat. See [`payment.service.ts`](apps/api/src/services/payment.service.ts).
- **Emails survive a Kafka outage.** Events are written to an outbox table in the same transaction as the booking, then relayed. The guarantees are listed in [docs/EVENTS.md](docs/EVENTS.md).
- **The server sets prices.** Prices sent by the browser are ignored.

## Run it locally

You need Docker, Node.js 22 or newer, and free [TMDB](https://www.themoviedb.org/settings/api) and [Razorpay test](https://dashboard.razorpay.com) keys. A [Groq](https://console.groq.com) key turns on the assistant.

```bash
git clone https://github.com/DevGami/bookyourshow.git
cd bookyourshow

# 1. Databases, Kafka, the mailer and a local inbox
docker compose up -d

# 2. API on http://localhost:5000
cp .env.example apps/api/.env      # then fill in the keys
cd apps/api
npm install
npx prisma migrate deploy
npm run dev
```

In a second terminal:

```bash
# 3. Web on http://localhost:3000
cd bookyourshow/apps/web
echo "NEXT_PUBLIC_API_URL=http://localhost:5000/api/v1" > .env.local
npm install
npm run dev
```

| Address | What it is |
|---|---|
| http://localhost:3000 | Web app |
| http://localhost:5000/api/v1/health | API and database status |
| http://localhost:8025 | Local inbox: every email the mailer sends |
| http://localhost:8080 | Kafka topics and messages |

Set `SMTP_HOST=localhost` and `SMTP_PORT=1025` in `apps/api/.env` so that emails sent by the API also land in the local inbox. To get an admin account, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (12 characters or more) before the API first starts.

The semantic film search is optional. Without it the assistant falls back to keyword search:

```bash
cd apps/rag-service
pip install -r requirements.txt
uvicorn main:app --port 8001
```

## Tests

| Suite | Command |
|---|---|
| API, against real PostgreSQL, MongoDB and Redis | `cd apps/api && npm test` |
| Browser, with a Razorpay test card and the live LLM | `cd apps/web && npm run test:e2e` |
| Mailer, with embedded Kafka | `cd apps/notification-service && mvn test` |

The API tests use separate `_test` databases and refuse to run against any others. They include 25 shoppers racing for one seat, several clicks on Pay at once, and the payment callback and webhook arriving together.

## Project structure

```
bookyourshow/
├── apps/
│   ├── api/                   Express, Prisma, Mongoose
│   ├── web/                   Next.js front end and Playwright tests
│   ├── notification-service/  Spring Boot mailer
│   └── rag-service/           FastAPI film search
├── docs/                      events, deployment, test report
├── infra/                     Caddy, VM bootstrap, backup and deploy scripts
├── docker-compose.yml         local stack
└── docker-compose.prod.yml    production stack
```

## Deployment

The web app is on Vercel. On each push to `main`, GitHub Actions runs the tests and publishes container images for the API, mailer and search. [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) describes running them on a single VM behind Caddy.

## Design

The site is a cinema foyer: a painted wall, letter boards, ticket stubs, and colour taken from each film's own poster. The house lights go down only on the seat map. The colours, type and print styles are in [`globals.css`](apps/web/src/app/globals.css); pages use names such as `ground` and `ink`, so the same components work in both rooms.

## Authors
- **Prasham Patel** [@prashampatel1234](https://github.com/prashampatel1234)
- **Dev Gami** ([@DevGami](https://github.com/DevGami))
- **Manas Jha** ([@mjha616](https://github.com/mjha616))


This started as their college project at PDEU.
