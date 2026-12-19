# BookYourShow web

The Next.js front end. Setup, architecture and tests are described in the [main README](../../README.md).

| Command | What it does |
|---|---|
| `npm run dev` | Start on http://localhost:3000 (the API must be running on port 5000) |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run test:e2e` | Playwright tests against the running local stack |

`NEXT_PUBLIC_API_URL` in `.env.local` points the app at the API.
