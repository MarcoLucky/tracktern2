import { expect, test } from "@playwright/test";

test("public navigation works with keyboard and unknown pages are branded", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
  await expect(page.getByRole("navigation", { name: "Public navigation" }).getByRole("link", { name: "Home" })).toBeVisible();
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

test("public navigation remains usable on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Public navigation" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /OJT journey/i })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
