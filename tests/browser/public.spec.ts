import { expect, test } from "@playwright/test";

test("landing navigation works with keyboard and unknown pages are branded", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.locator(".landing-nav-links .landing-nav-link")).toHaveText(["Home", "Login"]);
  await expect(nav.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("href", "/");
  await expect(nav.getByRole("link", { name: "Login" })).toHaveAttribute("href", "/login");
  await expect(nav.getByRole("link", { name: "Register" })).toHaveAttribute("href", "/register");
  await expect(nav.getByRole("link", { name: "Features" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "How It Works" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "FAQs" })).toHaveCount(0);
  await page.goto("/qdtr");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.goto("/login");
  const publicNav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(publicNav.getByRole("link", { name: "Home", exact: true })).toBeVisible();
  await expect(publicNav.getByRole("link", { name: "Login", exact: true })).toBeVisible();
  await expect(publicNav.getByRole("link", { name: "Register", exact: true })).toHaveAttribute("href", "/register");
  await page.goto("/register");
  await expect(page.getByRole("navigation", { name: "Footer navigation" })).toHaveCount(0);
  await page.goto("/does-not-exist");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Go home" }).click();
  await expect(page).toHaveURL("/");
});

test("landing navigation collapses into a standard link menu on mobile and tablet", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/");
  const menuButton = page.getByRole("button", { name: "Open navigation menu" });
  await expect(menuButton).toBeVisible();
  await expect(menuButton).toHaveAttribute("aria-expanded", "false");
  await menuButton.click();
  await expect(page.getByRole("button", { name: "Close navigation menu" })).toHaveAttribute("aria-expanded", "true");
  const menu = page.locator("#landing-mobile-menu");
  await expect(menu.getByRole("link")).toHaveCount(3);
  await expect(menu.locator(".landing-mobile-link")).toHaveText(["Home", "Login", "Register"]);
  for (const name of ["Home", "Login", "Register"]) {
    const link = menu.getByRole("link", { name });
    await expect(link).toBeVisible();
    await expect(link).toHaveCSS("min-height", "44px");
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Open navigation menu" })).toHaveAttribute("aria-expanded", "false");

  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Open navigation menu" })).toBeVisible();
  await page.getByRole("button", { name: "Open navigation menu" }).click();
  await expect(page.locator("#landing-mobile-menu").getByRole("link", { name: "Register" })).toBeVisible();
});

test("public navigation contains only Home, Login, and Register", async ({ page }) => {
  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    if (width < 1024) {
      await page.getByRole("button", { name: "Open navigation menu" }).click();
      const menu = page.locator("#landing-mobile-menu");
      await expect(menu.getByRole("link")).toHaveCount(3);
      for (const name of ["Home", "Login", "Register"]) {
        await expect(menu.getByRole("link", { name, exact: true })).toBeVisible();
      }
    } else {
      await expect(nav.getByRole("link")).toHaveCount(4);
      for (const name of ["Home", "Login", "Register"]) {
        await expect(nav.getByRole("link", { name, exact: true })).toBeVisible();
      }
    }
  }
});

test("landing footer is only shown on the home page at every viewport", async ({ page }) => {
  const footer = page.locator("footer");

  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(footer).toBeVisible();

    for (const path of ["/login", "/register", "/forgot-password"]) {
      await page.goto(path);
      await expect(footer).toBeHidden();
    }
  }
});

test("navigation stays on the current page when a destination is unavailable", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate("document.body.insertAdjacentHTML('beforeend', '<a href=\"/qdtr\">Unavailable destination</a>')");
  await page.getByRole("link", { name: "Unavailable destination" }).click();

  await expect(page).toHaveURL(/\/login$/);
  const alert = page.getByRole("alert").filter({ hasText: "That page isn't available yet." });
  await expect(alert).toContainText(
    "That page isn't available yet. You're still on this page.",
  );
  await page.getByRole("button", { name: "Dismiss page navigation message" }).click();
  await expect(alert).toHaveCount(0);

  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Register" }).click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
});

test("responses have security headers and cross-origin mutations are rejected", async ({ request }) => {
  const page = await request.get("/");
  expect(page.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(page.headers()["x-content-type-options"]).toBe("nosniff");
  const rejected = await request.post("/api/hello", { headers: { origin: "https://other.example", "x-ternskool-request": "1" } });
  expect(rejected.status()).toBe(403);
  const body = await rejected.json();
  expect(body.success).toBe(false);
  expect(body.requestId).toBe(rejected.headers()["x-request-id"]);
  const missing = await request.get("/api/v1/missing");
  expect(missing.status()).toBe(404);
  expect(await missing.json()).toMatchObject({ success: false, error: { code: "REQUEST_FAILED" }, requestId: missing.headers()["x-request-id"] });
  const allowed = await request.post("/api/hello", { headers: { origin: "http://127.0.0.1:41739", "x-ternskool-request": "1" } });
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
    headers: { authorization: `Bearer ${process.env.HEALTH_CHECK_TOKEN ?? ""}` },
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
    await expect(page.getByRole("navigation", { name: "Main navigation" })).toHaveCount(0);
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
