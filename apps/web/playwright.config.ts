import { defineConfig, devices } from "@playwright/test";

// End-to-end tests against the full local stack:
//   docker compose up -d   (Postgres, Mongo, Redis, Kafka, MailHog, notification-service)
//   apps/api: npm run dev  (with SMTP pointed at MailHog)
//   apps/web: npm run dev
// Payments run against Razorpay TEST mode only.
export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "e2e-report" }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
