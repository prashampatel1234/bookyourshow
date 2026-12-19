import { test, expect } from "@playwright/test";

test("home lists now-showing movies and every movie has bookable showtimes", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Now Showing" })).toBeVisible();

  const res = await request.get("http://localhost:5000/api/v1/movies/now-showing?city=Ahmedabad&limit=50");
  const movies: { slug: string; title: string }[] = (await res.json()).data.movies;
  expect(movies.length).toBeGreaterThan(0);

  // Regression: every active movie must have at least one bookable upcoming show
  for (const movie of movies) {
    await page.goto(`/movies/${movie.slug}/showtimes`);
    await expect(page.getByRole("heading", { name: `Showtimes for ${movie.title}` })).toBeVisible();
    await expect(page.locator('a[href^="/book/"]').first(), `${movie.title} has no bookable show`).toBeVisible();
  }
});

test("guests picking a show are sent to sign in, then land on the seat map", async ({ page, request }) => {
  const { createVerifiedUser, PASSWORD } = await import("./helpers");
  const email = await createVerifiedUser(request, "browse");

  await page.goto("/movies");
  await page.locator('a[href^="/movies/"]').first().click();
  // Showtimes are on the movie page itself: pick the last show of the first day
  await page.locator('#showtimes a[href^="/book/"]').last().click();

  await expect(page).toHaveURL(/\/auth\/login/);
  await page.getByPlaceholder("you@example.com").fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  await expect(page).toHaveURL(/\/book\//);
  await expect(page.getByText("Screen this way")).toBeVisible();
  await expect(page.getByText(/Available: \d+/)).toBeVisible();
  // Every seat button carries its server-computed price
  await expect(page.locator('button[title*="— ₹"]').first()).toBeVisible();
});
