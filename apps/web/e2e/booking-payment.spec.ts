import { test, expect, type Page, type FrameLocator } from "@playwright/test";
import { API, PASSWORD, createVerifiedUser, loginViaUi } from "./helpers";

// Full purchase with Razorpay in TEST mode: real checkout iframe, published
// test card, bank-simulator popup → booking confirmed → cancel → refund.
// Razorpay's checkout UI is third-party; selectors are kept loose on purpose.

const TEST_CARD = { number: "4100280000001007", expiry: "12/30", cvv: "123" };
const TEST_PHONE = "8160142375";

async function pickUpcomingShowtime(request: import("@playwright/test").APIRequestContext) {
  const movies = (await (await request.get(`${API}/movies/now-showing?city=Ahmedabad&limit=5`)).json()).data.movies;
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  for (const m of movies) {
    const res = await request.get(`${API}/showtimes?movieTmdbId=${m.tmdbId}&city=Ahmedabad&date=${tomorrow}`);
    const list = (await res.json()).data?.showtimes ?? [];
    if (list.length) return list[list.length - 1].id as string;
  }
  throw new Error("No upcoming showtime found");
}

async function chooseSeats(page: Page, count: number): Promise<string[]> {
  const free = page.locator('button[title*="— ₹"]:not([disabled])');
  await expect(free.first()).toBeVisible();
  const picked: string[] = [];
  for (let i = 0; i < count; i++) {
    const seat = free.nth(i * 2); // skip one to avoid neighbours of other test runs
    picked.push(((await seat.getAttribute("title")) ?? "").split(" ")[0]!);
    await seat.click();
  }
  return picked;
}

async function payWithTestCard(page: Page, checkout: FrameLocator) {
  // Contact step (skipped by Razorpay when prefill.contact is present)
  const contact = checkout.locator('input[type="tel"], input[name="contact"]').first();
  if (await contact.isVisible({ timeout: 5_000 }).catch(() => false)) {
    await contact.fill(TEST_PHONE);
    await checkout.getByRole("button", { name: "Continue", exact: true }).click();
  }

  await checkout.getByText("Cards", { exact: true }).first().click();
  // Razorpay formats these fields as you type, so type key by key like a person
  for (const [field, value] of [
    [checkout.getByPlaceholder(/card number/i), TEST_CARD.number],
    [checkout.getByPlaceholder(/MM ?\/ ?YY/i), TEST_CARD.expiry.replace("/", "")],
    [checkout.getByPlaceholder(/CVV/i), TEST_CARD.cvv],
  ] as const) {
    await field.click();
    await field.pressSequentially(value, { delay: 40 });
  }

  const popupPromise = page.context().waitForEvent("page", { timeout: 60_000 });
  await checkout.getByRole("button", { name: "Continue", exact: true }).click();
  const later = checkout.getByRole("button", { name: /maybe later|skip/i });
  if (await later.isVisible({ timeout: 5_000 }).catch(() => false)) await later.click();

  // Razorpay test-mode bank simulator
  const bank = await popupPromise;
  await bank.waitForLoadState();
  await bank.getByRole("button", { name: /^success$/i }).click();
}

test("book two seats, pay with a Razorpay test card, then cancel for a refund", async ({ page, request }) => {
  const email = await createVerifiedUser(request, "pay");

  // Save a phone number so checkout can prefill it
  const login = await request.post(`${API}/auth/login`, { data: { email, password: PASSWORD } });
  const token = (await login.json()).data.accessToken as string;
  await request.put(`${API}/auth/me`, { headers: { Authorization: `Bearer ${token}` }, data: { phone: TEST_PHONE } });

  await loginViaUi(page, email);
  const showtimeId = await pickUpcomingShowtime(request);
  await page.goto(`/book/${showtimeId}`);

  const seats = await chooseSeats(page, 2);
  await page.getByRole("button", { name: /^Pay ₹/ }).click();

  const checkout = page.frameLocator("iframe.razorpay-checkout-frame");
  await expect(checkout.getByText(/BookYourShow/i).first()).toBeVisible({ timeout: 30_000 });
  await payWithTestCard(page, checkout);

  // Back on our site: booking confirmed
  await expect(page).toHaveURL(/\/bookings\/BYS-[A-Z0-9]{6}/, { timeout: 60_000 });
  const bookingId = page.url().match(/BYS-[A-Z0-9]{6}/)![0];
  await expect(page.getByText("CONFIRMED").first()).toBeVisible();
  for (const s of seats) await expect(page.getByText(s, { exact: true }).first()).toBeVisible();

  const detail = await (await request.get(`${API}/bookings/${bookingId}`, { headers: { Authorization: `Bearer ${token}` } })).json();
  expect(detail.data.status).toBe("CONFIRMED");
  expect(detail.data.payment.status).toBe("CAPTURED");

  // Cancel → Razorpay test refund → seats released
  await page.getByRole("button", { name: "Cancel Booking" }).first().click();
  const cancelResponse = page.waitForResponse((r) => r.url().includes(`/bookings/${bookingId}/cancel`));
  await page.getByRole("button", { name: "Yes, Cancel" }).click();
  const cancel = await cancelResponse;
  const after = await (await request.get(`${API}/bookings/${bookingId}`, { headers: { Authorization: `Bearer ${token}` } })).json();

  if (cancel.ok()) {
    await expect(page.getByText("CANCELLED").first()).toBeVisible();
    expect(after.data.status).toBe("CANCELLED");
    expect(after.data.payment.status).toBe("REFUNDED");
    expect(after.data.payment.refundId).toMatch(/^rfnd_/);
  } else {
    // Razorpay refused the refund (account-level restriction in test mode).
    // The app must say so clearly and leave the paid booking untouched.
    const body = await cancel.json();
    test.info().annotations.push({ type: "razorpay-refund", description: body.error?.message });
    expect(cancel.status()).toBe(502);
    expect(body.error.code).toBe("PAYMENT_GATEWAY_ERROR");
    await expect(page.getByText(/Payment provider could not process the refund/)).toBeVisible();
    expect(after.data.status).toBe("CONFIRMED");
    expect(after.data.payment.status).toBe("CAPTURED");
  }
});

test("leave checkout, then pay later from the booking page", async ({ page, request }) => {
  const email = await createVerifiedUser(request, "later");
  const login = await request.post(`${API}/auth/login`, { data: { email, password: PASSWORD } });
  const token = (await login.json()).data.accessToken as string;
  const headers = { Authorization: `Bearer ${token}` };
  await request.put(`${API}/auth/me`, { headers, data: { phone: TEST_PHONE } });

  await loginViaUi(page, email);
  await page.goto(`/book/${await pickUpcomingShowtime(request)}`);
  await chooseSeats(page, 1);
  const orderResponse = page.waitForResponse((r) => r.url().endsWith("/payments/order") && r.request().method() === "POST");
  await page.getByRole("button", { name: /^Pay ₹/ }).click();
  const order = await orderResponse;
  expect(order.ok()).toBeTruthy();
  const bookingId = order.request().postDataJSON().bookingId as string;

  // Walk away from checkout and come back through the booking page
  await page.goto(`/bookings/${bookingId}`);
  await expect(page.getByText("Awaiting payment")).toBeVisible();
  await page.getByRole("button", { name: /^Pay ₹/ }).click();

  const checkout = page.frameLocator("iframe.razorpay-checkout-frame");
  await expect(checkout.getByText(/BookYourShow/i).first()).toBeVisible({ timeout: 30_000 });
  await payWithTestCard(page, checkout);

  await expect(page.getByText("Confirmed", { exact: true })).toBeVisible({ timeout: 60_000 });
  const detail = await (await request.get(`${API}/bookings/${bookingId}`, { headers })).json();
  expect(detail.data.payment.status).toBe("CAPTURED");

  await request.post(`${API}/bookings/${bookingId}/cancel`, { headers });
});

test("paying for a booking that was cancelled elsewhere explains why and refreshes", async ({ page, request }) => {
  const email = await createVerifiedUser(request, "stale");
  const login = await request.post(`${API}/auth/login`, { data: { email, password: PASSWORD } });
  const headers = { Authorization: `Bearer ${(await login.json()).data.accessToken}` };

  await loginViaUi(page, email);
  await page.goto(`/book/${await pickUpcomingShowtime(request)}`);
  await chooseSeats(page, 1);
  const orderResponse = page.waitForResponse((r) => r.url().endsWith("/payments/order") && r.request().method() === "POST");
  await page.getByRole("button", { name: /^Pay ₹/ }).click();
  const bookingId = (await orderResponse).request().postDataJSON().bookingId as string;

  await page.goto(`/bookings/${bookingId}`);
  await expect(page.getByText("Awaiting payment")).toBeVisible();
  expect((await request.post(`${API}/bookings/${bookingId}/cancel`, { headers })).ok()).toBeTruthy();

  await page.getByRole("button", { name: /^Pay ₹/ }).click();
  await expect(page.getByText(/Cannot pay for a booking/)).toBeVisible();
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
});

test("when the payment window cannot open, the customer lands on the unpaid ticket", async ({ page, request }) => {
  const email = await createVerifiedUser(request, "noload");
  await loginViaUi(page, email);
  await page.route("https://checkout.razorpay.com/**", (route) => route.abort());
  await page.goto(`/book/${await pickUpcomingShowtime(request)}`);
  await chooseSeats(page, 1);
  await page.getByRole("button", { name: /^Pay ₹/ }).click();

  await expect(page).toHaveURL(/\/bookings\/BYS-[A-Z0-9]{6}/);
  await expect(page.getByText(/payment window did not open/)).toBeVisible();
  await expect(page.getByText("Awaiting payment")).toBeVisible();
});
