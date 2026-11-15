import { expect, test } from "@playwright/test";

test("public navigation works with keyboard and unknown pages are branded", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
  const nav = page.getByRole("navigation", { name: "Public navigation" });
  await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
  await expect(nav.getByRole("link", { name: "QDTR" })).toHaveAttribute("href", "/qdtr");
  await expect(nav.getByRole("link", { name: "Login" })).toHaveAttribute("href", "/login");
  await expect(nav.getByRole("link", { name: "Register" })).toHaveAttribute("href", "/register");
  await expect(nav.getByRole("link")).toHaveCount(4);
  await expect(page.getByRole("navigation", { name: "Footer navigation" })).toHaveCount(0);
  await page.goto("/does-not-exist");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Go home" }).click();
  await expect(page).toHaveURL("/");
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
    await expect(page.getByRole("link", { name: "Return to public home" })).toBeVisible();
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
