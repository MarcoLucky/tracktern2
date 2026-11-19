import { expect, test } from "@playwright/test";

const requestHeaders = {
  origin: "http://127.0.0.1:41739",
  "x-tracktern-request": "1",
};

test("Intern registration redirects to email verification", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const submittedBodies: unknown[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/v1/auth/register/intern")) {
      submittedBodies.push(JSON.parse(request.postData() ?? "{}"));
    }
  });
  await page.goto("/register");

  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await expect(page.getByRole("img", { name: "An Intern and Instructor reviewing internship progress together." })).toBeHidden();
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  await expect(page.getByRole("heading", { name: "Start Your Internship Journey with Ternify." })).toHaveCount(0);

  await page.getByLabel("First Name").fill("Morgan");
  await page.getByLabel("Last Name").fill("Lee");
  await page.getByLabel("Email").fill(`intern-${crypto.randomUUID()}@example.invalid`);
  await page.locator('input[name="password"]').fill("A careful password 48!");
  await page.locator('input[name="confirmPassword"]').fill("A careful password 48!");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/verify-email$/);
  await expect(page.getByRole("heading", { name: "Verify your email", exact: true })).toBeVisible();
  await expect(page.getByText(/Intern account created|Your Intern ID is|Keep this ID as your account identifier/)).toHaveCount(0);
  expect(submittedBodies).toHaveLength(1);
  expect(Object.keys(submittedBodies[0] as Record<string, unknown>).sort()).toEqual([
    "confirmPassword",
    "email",
    "firstName",
    "lastName",
    "password",
  ]);
});

test("Instructor registration redirects to verification without displaying an Intern ID", async ({ page }) => {
  await page.goto("/register");
  const internOption = page.getByRole("radio", { name: "Intern" });
  await internOption.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Instructor" })).toBeChecked();

  await page.getByLabel("First Name").fill("Taylor");
  await page.getByLabel("Last Name").fill("Instructor");
  await page.getByLabel("Email").fill(`instructor-${crypto.randomUUID()}@example.invalid`);
  await page.locator('input[name="password"]').fill("Another careful passphrase 39!");
  await page.locator('input[name="confirmPassword"]').fill("Another careful passphrase 39!");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/verify-email$/);
  await expect(page.getByRole("heading", { name: "Verify your email", exact: true })).toBeVisible();
  await expect(page.getByText(/Intern ID|account created/)).toHaveCount(0);
  await expect(page.getByText(/invite|approval/i)).toHaveCount(0);
});

test("registration password and confirmation eye icons toggle independently", async ({ page }) => {
  await page.goto("/register");
  const password = page.locator('input[name="password"]');
  const confirmPassword = page.locator('input[name="confirmPassword"]');
  await password.fill("A registration password");
  await confirmPassword.fill("A confirmation password");

  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(confirmPassword).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show confirm password" }).click();
  await expect(confirmPassword).toHaveAttribute("type", "text");

  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(password).toHaveAttribute("type", "password");
  await expect(confirmPassword).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide confirm password" }).click();
  await expect(confirmPassword).toHaveAttribute("type", "password");
});

test("registration email and password fields show matching leading icons", async ({ page }) => {
  await page.goto("/register");
  const email = page.getByLabel("Email");
  const password = page.locator('input[name="password"]');
  const confirmPassword = page.locator('input[name="confirmPassword"]');

  await expect(email).toHaveClass(/pl-9/);
  await expect(email.locator("xpath=..").locator("span[aria-hidden='true'] svg")).toHaveCount(1);
  for (const field of [password, confirmPassword]) {
    await expect(field).toHaveClass(/pl-9/);
    await expect(field.locator("xpath=..").locator("span[aria-hidden='true'] svg")).toHaveCount(1);
  }
});

test("registration reports confirmation errors locally without submitting", async ({ page }) => {
  const registrations: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/auth/register/")) registrations.push(request.url());
  });
  await page.goto("/register");
  await page.getByLabel("First Name").fill("Morgan");
  await page.getByLabel("Last Name").fill("Lee");
  await page.getByLabel("Email").fill(`mismatch-${crypto.randomUUID()}@example.invalid`);
  await page.locator('input[name="password"]').fill("A careful password 48!");
  await page.locator('input[name="confirmPassword"]').fill("Another careful password 39!");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByText("Passwords do not match.")).toBeVisible();
  expect(registrations).toEqual([]);
});

test("registration API rejects weak passwords and mass-assigned fields", async ({ request }) => {
  const weakPassword = "Password12345";
  const response = await request.post("/api/v1/auth/register/intern", {
    headers: requestHeaders,
    data: {
      firstName: "Morgan",
      lastName: "Lee",
      email: `weak-${crypto.randomUUID()}@example.invalid`,
      password: weakPassword,
      confirmPassword: weakPassword,
      role: "INSTRUCTOR",
      internCode: "12345",
      status: "ACTIVE",
    },
  });

  expect(response.status()).toBe(422);
  const body = await response.text();
  expect(body).not.toContain(weakPassword);
  expect(JSON.parse(body)).toMatchObject({
    success: false,
    error: { code: "VALIDATION_FAILED" },
  });
});

for (const viewport of [
  { name: "mobile", width: 375, height: 812 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 800 },
]) {
  test(`registration layout fits the ${viewport.name} viewport`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/register");
    await expect(page.getByRole("radio", { name: "Intern" })).toBeVisible();
    await expect(page.getByLabel("First Name")).toBeVisible();
    const artwork = page.getByRole("img", { name: "An Intern and Instructor reviewing internship progress together." });
    const intro = page.getByRole("heading", { name: "Start Your Internship Journey with Ternify." });
    if (viewport.width < 1024) {
      await expect(artwork).toBeHidden();
      await expect(intro).toBeHidden();
    } else {
      await expect(artwork).toBeVisible();
      await expect(intro).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}
