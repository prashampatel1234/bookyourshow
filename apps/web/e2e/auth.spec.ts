import { test, expect } from "@playwright/test";
import { PASSWORD, uniqueEmail, waitForMail, loginViaUi, createVerifiedUser } from "./helpers";

test("sign up, verify the emailed OTP by typing it fast, and land signed in", async ({ page, request }) => {
  const email = uniqueEmail("signup");
  await page.goto("/auth/signup");
  await page.getByPlaceholder("John Doe").fill("E2E Signup");
  await page.getByPlaceholder("you@example.com").fill(email);
  await page.getByPlaceholder("Min 8 characters").fill(PASSWORD);
  await page.getByPlaceholder("Re-enter password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create Account" }).click();

  await expect(page).toHaveURL(/\/auth\/verify-email/);
  const otp = (await waitForMail(request, email, /verification code/i)).subject.match(/(\d{6})/)![1]!;

  await page.getByLabel("Digit 1").click();
  await page.keyboard.type(otp); // no delay: regression test for dropped digits
  await expect(page).toHaveURL(/localhost:3000\/?$/);
  // Signed in: the navbar shows the account menu with the first name
  await expect(page.getByRole("button", { name: /^E\s*E2E$/ })).toBeVisible();

  // Welcome email comes from the Java notification-service via Kafka
  await waitForMail(request, email, /welcome/i);
});

test("wrong password is rejected, right one signs in", async ({ page, request }) => {
  const email = await createVerifiedUser(request, "login");
  await page.goto("/auth/login");
  await page.getByPlaceholder("you@example.com").fill(email);
  await page.locator('input[type="password"]').fill("Wrong#Pass123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText(/invalid/i)).toBeVisible();
  await loginViaUi(page, email);
});

test("forgot password → email link → reset → sign in with the new password", async ({ page, request }) => {
  const email = await createVerifiedUser(request, "reset");
  await page.goto("/auth/login");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page).toHaveURL(/\/auth\/forgot-password/);
  await page.getByPlaceholder("you@example.com").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/reset link is on its way/i)).toBeVisible();

  const mail = await waitForMail(request, email, /reset/i);
  const link = mail.body.match(/https?:\/\/[^"'\s<>]*\/auth\/reset-password\?token=[A-Za-z0-9_-]+/)![0];
  await page.goto(link);

  const newPassword = "N3w#Password!x";
  await page.getByPlaceholder("Min 8 characters").fill(newPassword);
  await page.getByPlaceholder("Re-enter password").fill(newPassword);
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page).toHaveURL(/\/auth\/login/);
  await loginViaUi(page, email, newPassword);
});
