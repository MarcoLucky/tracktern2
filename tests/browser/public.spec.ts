import { expect, test } from "@playwright/test";

test("public navigation works with keyboard and unknown pages are branded", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
  const nav = page.getByRole("navigation", { name: "Public navigation" });
  await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "QDTR" })).toHaveAttribute("href", "/qdtr");
  await expect(nav.getByRole("link", { name: "Login" })).toHaveAttribute("href", "/login");
  await expect(nav.getByRole("link", { name: "Start free" })).toHaveAttribute("href", "/register");
  await expect(nav.getByRole("link")).toHaveCount(4);
  await page.goto("/qdtr");
  await expect(nav.getByRole("link", { name: "QDTR" })).toHaveAttribute("aria-current", "page");
  await page.goto("/login");
  await expect(nav.getByRole("link", { name: "Login" })).toHaveAttribute("aria-current", "page");
  await page.goto("/register");
  await expect(nav.getByRole("link", { name: "Start free" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("navigation", { name: "Footer navigation" })).toHaveCount(0);
  await page.goto("/does-not-exist");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Go home" }).click();
  await expect(page).toHaveURL("/");
});

test("public navigation collapses into an accessible menu on mobile and tablet", async ({ page }) => {
  for (const width of [375, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");

    const menuButton = page.getByRole("button", { name: "Open navigation menu" });
    await expect(menuButton).toBeVisible();
    await expect(menuButton).toHaveAttribute("aria-expanded", "false");

    await menuButton.click();
    await expect(page.getByRole("button", { name: "Close navigation menu" })).toHaveAttribute("aria-expanded", "true");
    const menu = page.locator("#public-mobile-navigation");
    await expect(menu.getByRole("link", { name: "Home" })).toBeVisible();
    await expect(menu.getByRole("link", { name: "QDTR" })).toHaveAttribute("href", "/qdtr");
    await expect(menu.getByRole("link", { name: "Login" })).toHaveAttribute("href", "/login");
    await expect(menu.getByRole("link", { name: "Start free" })).toHaveAttribute("href", "/register");

    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Open navigation menu" })).toHaveAttribute("aria-expanded", "false");
    await menuButton.click();
    await menu.getByRole("link", { name: "Login" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("button", { name: "Open navigation menu" })).toHaveAttribute("aria-expanded", "false");
  }

  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Public navigation" })).toBeVisible();
  await expect(page.getByRole("button", { name: /navigation menu/ })).toBeHidden();
});

test("public navigation aligns its links and styles Start free as a black button", async ({ page }) => {
  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");

    let nav = page.getByRole("navigation", { name: "Public navigation" });
    if (width < 1024) {
      await page.getByRole("button", { name: "Open navigation menu" }).click();
      nav = page.locator("#public-mobile-navigation");
    }

    const links = nav.getByRole("link");
    const metrics = await links.evaluateAll((elements) => elements.map((element) => {
      const bounds = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        top: bounds.top,
        height: bounds.height,
        display: style.display,
        alignItems: style.alignItems,
        backgroundColor: style.backgroundColor,
        color: style.color,
      };
    }));

    expect(metrics).toHaveLength(4);
    expect(metrics.every((item) => item.display === "flex" && item.alignItems === "center")).toBe(true);
    expect(Math.max(...metrics.map((item) => item.height)) - Math.min(...metrics.map((item) => item.height))).toBeLessThanOrEqual(1);
    expect(metrics[3]).toMatchObject({ backgroundColor: "rgb(0, 0, 0)", color: "rgb(255, 255, 255)" });

    if (width >= 1024) {
      const centers = metrics.map((item) => item.top + item.height / 2);
      expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(1);
    }
  }
});

test("footer is visible on mobile and tablet only on the home page", async ({ page }) => {
  const footer = page.locator("footer");

  for (const width of [375, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(footer).toBeVisible();

    for (const path of ["/login", "/register", "/forgot-password"]) {
      await page.goto(path);
      await expect(footer).toBeHidden();
    }
  }

  await page.setViewportSize({ width: 1280, height: 900 });
  for (const path of ["/", "/login", "/register", "/forgot-password"]) {
    await page.goto(path);
    await expect(footer).toBeVisible();
  }
});

test("navigation stays on the current page when a destination is unavailable", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("navigation", { name: "Public navigation" }).getByRole("link", { name: "QDTR" }).click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("alert")).toContainText(
    "That page isn't available yet. You're still on this page.",
  );
  await page.getByRole("button", { name: "Dismiss page navigation message" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);

  await page.getByRole("navigation", { name: "Public navigation" }).getByRole("link", { name: "Start free" }).click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
});

test("responses have security headers and cross-origin mutations are rejected", async ({ request }) => {
  const page = await request.get("/");
  expect(page.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(page.headers()["x-content-type-options"]).toBe("nosniff");
  const rejected = await request.post("/api/hello", { headers: { origin: "https://other.example", "x-tracktern-request": "1" } });
  expect(rejected.status()).toBe(403);
  const body = await rejected.json();
  expect(body.success).toBe(false);
  expect(body.requestId).toBe(rejected.headers()["x-request-id"]);
  const missing = await request.get("/api/v1/missing");
  expect(missing.status()).toBe(404);
  expect(await missing.json()).toMatchObject({ success: false, error: { code: "REQUEST_FAILED" }, requestId: missing.headers()["x-request-id"] });
  const allowed = await request.post("/api/hello", { headers: { origin: "http://127.0.0.1:41739", "x-tracktern-request": "1" } });
  expect(allowed.status()).not.toBe(403);
});

test("health endpoints expose liveness and protect readiness", async ({ request }) => {
  const live = await request.get("/api/v1/health/live");
  expect(live.status()).toBe(200);
  expect(await live.json()).toMatchObject({ success: true, data: { status: "live" } });

  const ready = await request.get("/api/v1/health/ready");
  expect(ready.status()).toBe(401);
  expect(await ready.json()).toMatchObject({ success: false, error: { code: "UNAUTHORIZED" } });
});

test("authorized readiness checks the local D1 and R2 bindings", async ({ request }) => {
  const ready = await request.get("/api/v1/health/ready", {
    headers: { authorization: "Bearer tracktern-browser-test-health-token-000000000000" },
  });
  expect(ready.status()).toBe(200);
  expect(await ready.json()).toMatchObject({ success: true, data: { status: "ready", environment: "local" } });
});

test("Intern and Instructor placeholders use separate protected shells", async ({ page }) => {
  for (const [path, title, portal] of [
    ["/intern", "Intern sign-in required", "Intern portal"],
    ["/instructor", "Instructor sign-in required", "Instructor portal"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText(portal)).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Public navigation" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  }
});

test("CSP blocks injected inline scripts", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.headers()["content-security-policy"]).toMatch(/script-src 'self' 'nonce-/);
  const scriptNonce = await page.locator("script[nonce]").first().evaluate((script) => (script as HTMLScriptElement).nonce);
  expect(response?.headers()["content-security-policy"]).toContain(`'nonce-${scriptNonce}'`);
  const ran = await page.evaluate(() => {
    const script = document.createElement("script");
    script.textContent = "window.__injectedScriptRan = true";
    document.body.appendChild(script);
    return Reflect.get(window, "__injectedScriptRan");
  });
  expect(ran).toBeUndefined();
});
