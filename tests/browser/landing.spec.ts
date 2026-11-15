import { expect, test } from "@playwright/test";

test("landing page shows its sections, loaded images, and ordered headings", async ({ page }) => {
  const failedImages: string[] = [];
  const failedStylesheets: string[] = [];
  page.on("response", (response) => {
    if (response.request().resourceType() === "image" && !response.ok()) failedImages.push(response.url());
    if (response.request().resourceType() === "stylesheet" && !response.ok()) failedStylesheets.push(response.url());
  });
  await page.goto("/");
  await page.waitForLoadState("networkidle");

  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "One place for the work that makes up an internship.",
    "Two roles. One connected workflow.",
    "Designed around a clear, auditable foundation.",
    "Start your TrackTern journey.",
  ]);
  await expect(page.getByRole("heading", { level: 3 })).toHaveCount(9);
  await expect(page.locator("main").getByText(/lorem ipsum/i)).toHaveCount(0);

  const images = await page.locator("img").evaluateAll((items) => items.map((image) => ({
    alt: (image as HTMLImageElement).alt, loaded: (image as HTMLImageElement).naturalWidth > 0,
  })));
  expect(images.length).toBeGreaterThanOrEqual(2);
  expect(images.every((image) => image.alt && image.loaded)).toBe(true);
  expect(failedImages).toEqual([]);
  expect(failedStylesheets).toEqual([]);
});

test("role and public calls to action use canonical routes without private requests", async ({ page }) => {
  const apiRequests: string[] = [];
  page.on("request", (request) => { if (new URL(request.url()).pathname.startsWith("/api/")) apiRequests.push(request.url()); });
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Intern login" }).first()).toHaveAttribute("href", "/login?role=intern");
  await expect(page.getByRole("link", { name: "Instructor login" }).first()).toHaveAttribute("href", "/login?role=instructor");
  await expect(page.getByRole("link", { name: "Create an account" }).first()).toHaveAttribute("href", "/register");
  await expect(page.getByRole("link", { name: "Open QDTR" }).first()).toHaveAttribute("href", "/qdtr");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator("#main-content").focus();
  await page.keyboard.press("Tab");
  const firstAction = page.getByRole("link", { name: "Create an account" }).first();
  await expect(firstAction).toBeFocused();
  expect(await firstAction.evaluate((link) => getComputedStyle(link).outlineStyle)).not.toBe("none");
  expect(apiRequests).toEqual([]);
});

test("attendance preview shows a live Manila clock anchored to server time", async ({ page }) => {
  await page.goto("/");
  const clock = page.getByTestId("server-clock-time");
  const initialTimestamp = await clock.getAttribute("datetime");
  await expect(clock).toContainText(/AM|PM/);
  await expect(page.getByText(/UTC\+8 Manila/)).toBeVisible();
  await expect.poll(() => clock.getAttribute("datetime"), { timeout: 3000 }).not.toBe(initialTimestamp);
});

test("reduced-motion preference keeps the page and actions available", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
  await expect(page.getByRole("link", { name: "Create an account" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Open QDTR" }).first()).toBeVisible();
});

test("landing page has page metadata and brand icon", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("TrackTern | OJT Monitoring System");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /record attendance and submit reports/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "TrackTern | OJT Monitoring System");
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary");
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", "/images/favicon.png");
  const icon = await page.request.get("/images/favicon.png");
  expect(icon.ok()).toBe(true);
});

test("dark primary buttons use white text and navbar links are larger", async ({ page }) => {
  await page.goto("/");
  const primary = page.getByRole("link", { name: "Create an account" }).first();
  await expect(primary).toHaveCSS("color", "rgb(255, 255, 255)");
  const nav = page.getByRole("navigation", { name: "Public navigation" });
  for (const name of ["Home", "QDTR", "Login", "Register"]) {
    await expect(nav.getByRole("link", { name })).toHaveCSS("font-size", "14px");
  }
});

for (const viewport of [{ name: "mobile", width: 375, height: 812 }, { name: "tablet", width: 768, height: 1024 }, { name: "desktop", width: 1280, height: 800 }]) {
  test(`landing page fits the ${viewport.name} viewport`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/");
    await expect(page.getByRole("navigation", { name: "Public navigation" }).getByRole("link", { name: "QDTR" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Intern login" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Instructor login" }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await page.locator("main").evaluate((main) => Math.round(main.getBoundingClientRect().width))).toBe(viewport.width);
  });
}
