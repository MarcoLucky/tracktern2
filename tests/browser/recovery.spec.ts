import { expect, test } from "@playwright/test";

test("recovery guides users through a generic request, code, and new password", async ({ page }) => {
  const paths: string[] = [];
  await page.route("**/api/v1/auth/password/**", async (route) => {
    paths.push(new URL(route.request().url()).pathname);
    await route.fulfill({ json: { success: true, data: {}, requestId: "browser-test" } });
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/forgot-password");
  await page.getByLabel("Email address").fill("person@example.invalid");
  await page.getByRole("button", { name: "Request code" }).click();
  await expect(page.getByText(/If the account is eligible/)).toBeVisible();
  await expect(page.getByLabel("Email address")).toHaveValue("person@example.invalid");
  await expect(page.getByRole("button", { name: /Request another code in/ })).toBeDisabled();
  await page.getByLabel("Verification code").fill("12345678");
  await page.getByRole("button", { name: "Verify code" }).click();
  await page.locator('input[name="newPassword"]').fill("A new password for testing");
  await page.locator('input[name="confirmPassword"]').fill("A new password for testing");
  await page.getByRole("button", { name: "Reset password" }).click();
  await expect(page).toHaveURL(/\/login\?reset=1/);
  await expect(page.getByText("Password reset. Sign in with your new password.")).toBeVisible();
  expect(paths).toEqual(["/api/v1/auth/password/forgot", "/api/v1/auth/password/verify", "/api/v1/auth/password/reset"]);
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain("12345678");
});

test("verification offers resend and accessible invalid-code feedback", async ({ page }) => {
  await page.route("**/api/v1/auth/email-verification/confirm", (route) => route.fulfill({
    status: 400,
    json: { success: false, error: { code: "OTP_INVALID", message: "Invalid" }, requestId: "browser-test" },
  }));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/verify-email");
  await expect(page.getByRole("heading", { name: "Verify your email", exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "An Intern and Instructor reviewing progress together." })).toBeVisible();
  await expect(page.getByLabel("Email address")).toHaveCount(0);
  await page.getByLabel("Verification code").fill("12345678");
  await page.getByRole("button", { name: "Verify code" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "incorrect or expired" })).toContainText("incorrect or expired");
  await expect(page.getByRole("button", { name: "Resend code" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

for (const [role, destination] of [["INTERN", "/intern"], ["INSTRUCTOR", "/instructor"]] as const) {
  test(`verification redirects ${role} to the dashboard`, async ({ page }) => {
    await page.route("**/api/v1/auth/email-verification/confirm", (route) => route.fulfill({
      json: { success: true, data: { verified: true, role }, requestId: "browser-test" },
    }));
    await page.route(`**${destination}`, (route) => route.fulfill({
      status: 200, contentType: "text/html", body: "<html><body>Dashboard</body></html>",
    }));
    await page.goto("/verify-email");
    await page.getByLabel("Verification code").fill("12345678");
    await page.getByRole("button", { name: "Verify code" }).click();
    await expect(page).toHaveURL(new RegExp(`${destination}$`));
    await expect(page.getByText("Dashboard")).toBeVisible();
  });
}
