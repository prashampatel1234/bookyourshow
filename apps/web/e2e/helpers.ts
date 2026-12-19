import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const API = process.env.E2E_API_URL ?? "http://localhost:5000/api/v1";
const MAILHOG = process.env.E2E_MAILHOG_URL ?? "http://localhost:8025/api/v2";

export const PASSWORD = "E2eFlow#2026x";

export function uniqueEmail(tag: string): string {
  return `e2e.${tag}.${Date.now()}@example.test`;
}

/** Waits for an email to `to` whose subject matches, and returns subject + decoded body. */
export async function waitForMail(request: APIRequestContext, to: string, subject: RegExp) {
  for (let i = 0; i < 40; i++) {
    const res = await request.get(`${MAILHOG}/search?kind=to&query=${encodeURIComponent(to)}`);
    const json = await res.json();
    for (const item of json.items ?? []) {
      const subj = decodeMimeHeader(item.Content.Headers.Subject?.[0] ?? "");
      if (subject.test(subj)) {
        const raw = item.MIME?.Parts?.length ? item.MIME.Parts.map((p: { Body: string }) => p.Body).join("\n") : item.Content.Body;
        return { subject: subj, body: raw.replace(/=\r?\n/g, "").replace(/=3D/g, "=") as string };
      }
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No email to ${to} matching ${subject}`);
}

function decodeMimeHeader(value: string): string {
  // RFC 2047: whitespace between adjacent encoded-words is not part of the text
  return value.replace(/\?=\s+=\?/g, "?==?").replace(/=\?UTF-8\?Q\?([^?]*)\?=/gi, (_, q: string) =>
    decodeURIComponent(q.replace(/_/g, " ").replace(/=([0-9A-F]{2})/gi, "%$1")),
  ).replace(/\s+/g, " ");
}

/** Creates and verifies an account through the real API + email OTP. */
export async function createVerifiedUser(request: APIRequestContext, tag: string) {
  const email = uniqueEmail(tag);
  const signup = await request.post(`${API}/auth/signup`, { data: { name: `E2E ${tag}`, email, password: PASSWORD } });
  expect(signup.status()).toBe(201);
  const mail = await waitForMail(request, email, /verification code/i);
  const otp = mail.subject.match(/(\d{6})/)![1];
  const verify = await request.post(`${API}/auth/verify-otp`, { data: { email, otp } });
  expect(verify.ok()).toBeTruthy();
  return email;
}

export async function loginViaUi(page: Page, email: string, password = PASSWORD) {
  await page.goto("/auth/login");
  await page.getByPlaceholder("you@example.com").fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/localhost:3000\/?$/);
}
