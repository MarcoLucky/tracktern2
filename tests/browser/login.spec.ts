import { expect, test } from "@playwright/test";

test("login redirects an unverified registration to verification", async ({ page }) => {
  await page.route("**/api/v1/auth/login", (route) => route.fulfill({
    status: 403,
    json: { success: false, error: { code: "EMAIL_NOT_VERIFIED", message: "Verify your email" }, requestId: "test" },
  }));
  await page.goto("/login");
  await page.getByLabel("Email Address").fill("person@example.invalid");
  await page.locator("#login-password").fill("A careful password 48!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/verify-email$/);
  await expect(page.getByLabel("Verification code")).toBeVisible();
});

test("login page matches the public layout and defaults Google sign-in to Intern", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Sign In your Account" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Seamless Daily OJT Attendance/ })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Public navigation" })).toBeVisible();
  await expect(page.getByRole("img", { name: "An Intern and Instructor reviewing progress together." }))
    .toHaveAttribute("src", /%2Fimages%2Flogin-page\.jpg/);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Intern" })).toBeChecked();
  await expect(page.getByLabel("Email Address")).toBeVisible();
  await expect(page.locator("#login-password")).toBeVisible();

  const googleLink = page.getByRole("link", { name: "Sign in with Google" });
  await expect(googleLink).toHaveAttribute("href", "/api/v1/auth/google?role=INTERN");
  await page.getByRole("radio", { name: "Intern" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Instructor" })).toBeChecked();
  await expect(googleLink).toHaveAttribute("href", "/api/v1/auth/google?role=INSTRUCTOR");
  await expect(page.getByText(/This selection applies only to first-time Google registration/)).toHaveCount(0);
  await expect(page.getByText("Sessions last up to 12 hours.")).toHaveCount(0);
  await expect(page.getByText("Server-verified access")).toHaveCount(0);
});

test("login password eye toggles password visibility", async ({ page }) => {
  await page.goto("/login");
  const password = page.locator("#login-password");
  await password.fill("my-login-password");
  await expect(password).toHaveAttribute("type", "password");

  await page.getByRole("button", { name: "Show account password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(page.getByRole("button", { name: "Hide account password" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Hide account password" }).click();
  await expect(password).toHaveAttribute("type", "password");
});

test("login is card-only on mobile and tablet while desktop retains the artwork layout", async ({ page }) => {
  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Sign In your Account" })).toBeVisible();
    const artwork = page.getByRole("img", { name: "An Intern and Instructor reviewing progress together." });
    const intro = page.getByRole("heading", { name: /Seamless Daily OJT Attendance/ });
    if (width < 1024) {
      await expect(artwork).toBeHidden();
      await expect(intro).toBeHidden();
    } else {
      await expect(artwork).toBeVisible();
      await expect(intro).toBeVisible();
    }
    await expect(page.getByLabel("Email Address")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});

test("login screen gives safe recovery messages for Google callback outcomes", async ({ page }) => {
  await page.goto("/login?error=account_link_conflict");
  await expect(page.getByRole("alert")).toContainText("accounts are not automatically linked");
  await expect(page.getByRole("link", { name: /Register as an Intern or Instructor/ })).toHaveAttribute("href", "/register");
});

test("Google OAuth rejects a callback whose origin differs from the request", async ({ request }) => {
  const response = await request.get("/api/v1/auth/google?role=INTERN", { maxRedirects: 0 });
  expect(response.status()).toBe(303);
  const destination = new URL(response.headers().location);
  expect(destination.origin).toBe("http://localhost:5173");
  expect(destination.pathname).toBe("/login");
  expect(destination.searchParams.get("error")).toBe("invalid_callback");
});
