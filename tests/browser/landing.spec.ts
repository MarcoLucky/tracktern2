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
  await expect(page.locator("main").getByRole("heading", { level: 2 })).toHaveText([
    "Everything Needed for Practicum Success",
    "How It Works",
    "Tailored for Every Practicum Stakeholder",
    "Ready to simplify your OJT compliance?",
  ]);
  await expect(page.getByRole("heading", { level: 3 })).toHaveCount(11);
  await expect(page.getByRole("heading", { name: "Streamline Your University Internship & OJT Compliance." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Automated Daily Time Record (DTR)" })).toBeVisible();
  await expect(page.locator("main").getByText(/lorem ipsum/i)).toHaveCount(0);

  const heroImage = page.getByRole("img", { name: "An intern and instructor reviewing progress together" });
  const imageDimensions = await heroImage.evaluate((image) => {
    const element = image as HTMLImageElement;
    const bounds = element.getBoundingClientRect();
    return {
      intrinsicRatio: element.naturalWidth / element.naturalHeight,
      renderedRatio: bounds.width / bounds.height,
    };
  });
  expect(Math.abs(imageDimensions.intrinsicRatio - imageDimensions.renderedRatio)).toBeLessThan(0.02);

  const images = await page.locator("img").evaluateAll((items) => items.map((image) => ({
    alt: (image as HTMLImageElement).alt,
    hasAlt: (image as HTMLImageElement).hasAttribute("alt"),
    loaded: (image as HTMLImageElement).naturalWidth > 0,
  })));
  expect(images.length).toBeGreaterThanOrEqual(2);
  expect(images.every((image) => image.hasAlt && image.loaded)).toBe(true);
  expect(images.some((image) => image.alt)).toBe(true);
  expect(failedImages).toEqual([]);
  expect(failedStylesheets).toEqual([]);
});

test("role and public calls to action use canonical routes without private requests", async ({ page }) => {
  const apiRequests: string[] = [];
  page.on("request", (request) => { if (new URL(request.url()).pathname.startsWith("/api/")) apiRequests.push(request.url()); });
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Get Started as Intern" })).toHaveAttribute("href", "/register");
  await expect(page.getByRole("link", { name: "Create Trainee Account" })).toHaveAttribute("href", "/register");
  await expect(page.getByRole("link", { name: "Faculty Login Portal" })).toHaveAttribute("href", "/login?role=instructor");
  await expect(page.getByRole("link", { name: "Features", exact: true })).toHaveAttribute("href", "/#capabilities");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator("#main-content").focus();
  await page.keyboard.press("Tab");
  const firstAction = page.getByRole("link", { name: "Get Started as Intern" });
  await expect(firstAction).toBeFocused();
  expect(await firstAction.evaluate((link) => getComputedStyle(link).outlineStyle)).not.toBe("none");
  expect(apiRequests).toEqual([]);
});

test("landing hero shows the practicum target and digital tracking metrics", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Standard requirement", { exact: true })).toBeVisible();
  await expect(page.getByText("486 Hrs")).toBeVisible();
  await expect(page.getByText("Hours tracking", { exact: true })).toBeVisible();
  await expect(page.getByText("Digital records", { exact: true })).toBeVisible();
  await expect(page.getByText("Paperless", { exact: true })).toBeVisible();
  await expect(page.getByText("Reports & journals", { exact: true })).toBeVisible();
  await expect(page.getByText("Progress view", { exact: true })).toBeVisible();
  await expect(page.getByText("Connected", { exact: true })).toBeVisible();
  await expect(page.getByText("Intern + instructor", { exact: true })).toBeVisible();
});

test("page titles, descriptions, and cards share the same design scale", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const titleSizes: string[] = [];
  const descriptionSizes: string[] = [];
  const cardStyles: { borderRadius: string; padding: string }[] = [];

  for (const route of ["/", "/login", "/register"]) {
    await page.goto(route);
    titleSizes.push(await page.getByRole("heading", { level: 1 }).first().evaluate((element) => getComputedStyle(element).fontSize));
    descriptionSizes.push(await page.locator(".ui-description").first().evaluate((element) => getComputedStyle(element).fontSize));
    cardStyles.push(await page.locator(".ui-card").first().evaluate((element) => {
      const style = getComputedStyle(element);
      return { borderRadius: style.borderRadius, padding: style.padding };
    }));
  }

  expect([...new Set(titleSizes)], `Heading sizes: ${titleSizes.join(", ")}`).toHaveLength(1);
  expect([...new Set(descriptionSizes)], `Description sizes: ${descriptionSizes.join(", ")}`).toHaveLength(1);
  expect(
    [...new Set(cardStyles.map((style) => `${style.borderRadius}/${style.padding}`))],
    `Card styles: ${cardStyles.map((style) => `${style.borderRadius}/${style.padding}`).join(", ")}`,
  ).toHaveLength(1);
});

test("reduced-motion preference keeps the page and actions available", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
  await expect(page.getByRole("link", { name: "Get Started as Intern" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Features", exact: true })).toBeVisible();
});

test("landing page has page metadata and brand icon", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("TernSkool | OJT Monitoring System");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /record attendance and submit reports/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "TernSkool | OJT Monitoring System");
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary");
  await expect(page.getByRole("link", { name: "TernSkool home" }).first()).toBeVisible();
  await expect(page.getByRole("img", { name: "TernSkool" }).first()).toHaveAttribute("src", "/images/logo.svg");
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", "/images/header.svg");
  const icon = await page.request.get("/images/header.svg");
  expect(icon.ok()).toBe(true);
});

test("dark primary buttons use white text and navbar links are larger", async ({ page }) => {
  await page.goto("/");
  const primary = page.getByRole("link", { name: "Get Started as Intern" });
  await expect(primary).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(primary).toHaveCSS("background-color", "rgb(0, 71, 152)");
  for (const text of ["MODULE: 01 // DTR", "Practicum management / intern + instructor", "Access: Intern account", "Phase / Start"]) {
    await expect(page.getByText(text, { exact: true })).toHaveCount(0);
  }

  await page.goto("/login");
  await expect(page.getByText("TERNSKOOL / AUTHENTICATION", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Need help signing in? Contact your OJT coordinator or department advisor.", { exact: true })).toHaveCount(0);

  await page.goto("/register");
  await expect(page.getByText("TERNSKOOL / REGISTRATION", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Need help enrolling? Contact your OJT coordinator or department advisor.", { exact: true })).toHaveCount(0);

  const nav = page.getByRole("navigation", { name: "Public navigation" });
  for (const name of ["Home", "Login", "Start free"]) {
    await expect(nav.getByRole("link", { name })).toHaveCSS("font-size", "14px");
  }
});

for (const viewport of [{ name: "mobile", width: 375, height: 812 }, { name: "tablet", width: 768, height: 1024 }, { name: "desktop", width: 1280, height: 800 }]) {
  test(`landing page fits the ${viewport.name} viewport`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/");
    if (viewport.width < 1024) {
      await page.getByRole("button", { name: "Open navigation menu" }).click();
      await expect(page.locator("#public-mobile-navigation").getByRole("link", { name: "Start free" })).toBeVisible();
    } else {
      await expect(page.getByRole("navigation", { name: "Public navigation" }).getByRole("link", { name: "Start free" })).toBeVisible();
    }
    await expect(page.getByRole("link", { name: "Create Trainee Account" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Faculty Login Portal" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await page.locator("main").evaluate((main) => Math.round(main.getBoundingClientRect().width))).toBe(viewport.width);
  });
}
