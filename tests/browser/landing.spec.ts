import { expect, test } from "@playwright/test";

test("landing page has metadata and makes no private API requests", async ({ page }) => {
  const apiRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/")) apiRequests.push(request.url());
  });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveTitle("TernSkool | OJT Monitoring System");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /record attendance and submit reports/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "TernSkool | OJT Monitoring System");
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary");
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", "/images/header.svg");
  expect((await page.request.get("/images/header.svg")).ok()).toBe(true);
  expect(apiRequests).toEqual([]);
});

test("authentication pages retain their public navigation and concise copy", async ({ page }) => {
  for (const [route, label] of [["/login", "AUTHENTICATION"], ["/register", "REGISTRATION"]]) {
    await page.goto(route);
    await expect(page.getByText(`TERNSKOOL / ${label}`, { exact: true })).toHaveCount(0);
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    for (const name of ["Home", "Login", "Register"]) {
      await expect(nav.getByRole("link", { name, exact: true })).toHaveCSS("font-size", "14px");
    }
  }
});

test("landing page smoke test shows the hero and controls the FAQ accordion", async ({ page }) => {
  await page.goto("/");

  await expect(page.locator("#hero-title")).toBeVisible();

  const firstQuestion = page.locator(".faq-item").nth(0);
  const secondQuestion = page.locator(".faq-item").nth(1);
  await expect(page.locator(".faq-item[open]")).toHaveCount(0);
  await expect(firstQuestion.locator("summary")).toHaveAttribute("aria-expanded", "false");
  await secondQuestion.locator("summary").click();
  await expect(secondQuestion.locator("summary")).toHaveAttribute("aria-expanded", "true");
  await expect(secondQuestion.locator("p")).toContainText("TernSkool is for students and instructors.");
  await expect(firstQuestion.locator("summary")).toHaveAttribute("aria-expanded", "false");
});

test("landing FAQs start collapsed by default", async ({ page }) => {
  await page.goto("/");

  await expect(page.locator(".faq-item[open]")).toHaveCount(0);
  await expect(page.locator(".faq-item").first().locator("summary")).toHaveAttribute("aria-expanded", "false");
});

test("landing FAQs display the approved answers and omit the attendance question", async ({ page }) => {
  await page.goto("/");

  const faqItems = page.locator(".faq-item");
  await expect(faqItems).toHaveCount(4);
  await expect(faqItems.nth(0)).toContainText("Students can record their attendance and submit required work");
  await expect(faqItems.nth(1)).toContainText("Students use it to log attendance and send in submissions");
  await expect(faqItems.nth(2)).toContainText("If a submission is rejected, you'll see the reason");
  await expect(faqItems.nth(3)).toContainText("Your data is used only to run the platform");
  await expect(page.getByText("How do I record my attendance?")).toHaveCount(0);
});

test("landing calls to action use the existing authentication routes", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Get Started as Intern" })).toHaveAttribute("href", "/register");
  await expect(page.getByRole("link", { name: "Sign In to Portal" })).toHaveAttribute("href", "/login");
  await expect(page.getByRole("link", { name: "Get Started", exact: true }).first()).toHaveAttribute("href", "/register");
  await expect(page.getByRole("link", { name: "Login", exact: true })).toHaveAttribute("href", "/login");
});

test("landing sections expose the requested copy and hero illustration", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  for (const heading of [
    "Effortless Tracking",
    "Secure Records",
    "Stay Connected",
    "Everything you need for practicum success.",
    "Built for interns and educators.",
    "Get started in 4 simple steps.",
    "Frequently Asked Questions",
    "Start your internship journey with TernSkool.",
  ]) {
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }
  const heroImage = page.getByRole("img", { name: "An instructor and intern shaking hands." });
  await expect(heroImage).toBeVisible();
  await expect.poll(async () => heroImage.evaluate((image) => image.getBoundingClientRect().width)).toBeGreaterThan(600);
  const heroTypography = await page.locator(".hero-heading").evaluate((heading) => ({
    fontFamily: getComputedStyle(heading).fontFamily,
    fontSize: Number.parseFloat(getComputedStyle(heading).fontSize),
  }));
  const sectionTypography = await page.locator(".section-heading").first().evaluate((heading) => ({
    fontFamily: getComputedStyle(heading).fontFamily,
    fontSize: Number.parseFloat(getComputedStyle(heading).fontSize),
  }));
  expect(heroTypography.fontFamily).toContain("Inter Variable");
  expect(heroTypography.fontSize).toBe(40);
  expect(sectionTypography.fontFamily).toContain("Inter Variable");
  expect(sectionTypography.fontSize).toBe(30);
  await expect(page.locator(".faq-illustration img")).toHaveAttribute("src", /thinking\.jpg/);
});

test("mobile workflow steps animate as they enter the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");

  const workflowTrack = page.locator(".workflow-track");
  await expect.poll(async () => workflowTrack.evaluate((track) =>
    getComputedStyle(track, "::before").transform,
  )).toBe("matrix(1, 0, 0, 0, 0, 0)");

  const firstStep = page.locator("[data-workflow-node]").first();
  await expect(firstStep).toHaveCSS("opacity", "0.35");
  await firstStep.evaluate((node) => {
    const top = node.getBoundingClientRect().top + window.scrollY;
    window.scrollTo(0, top - window.innerHeight * 0.675);
  });

  await expect.poll(async () => Number(await firstStep.evaluate((node) => getComputedStyle(node).opacity)))
    .toBeGreaterThan(0.35);
  await expect.poll(async () => Number(await firstStep.evaluate((node) => getComputedStyle(node).opacity)))
    .toBeLessThan(1);

  const connectorStyle = await workflowTrack.evaluate((track) => {
    const style = getComputedStyle(track, "::before");
    return { maskImage: style.maskImage, width: style.width };
  });
  expect(connectorStyle.maskImage).toContain("data:image/svg+xml");
  expect(connectorStyle.width).toBe("20px");
  await expect.poll(async () => Number(await workflowTrack.evaluate((track) =>
    getComputedStyle(track).getPropertyValue("--workflow-line-progress"),
  ))).toBeGreaterThan(0);
  await expect.poll(async () => Number(await workflowTrack.evaluate((track) =>
    getComputedStyle(track).getPropertyValue("--workflow-line-progress"),
  ))).toBeLessThan(1);
});

test("sticky landing navbar surface spans the viewport while its content stays centered", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");

  await page.evaluate(() => window.scrollTo(0, 100));

  const navbar = page.locator(".landing-nav-wrap");
  await expect(navbar).toHaveClass(/is-scrolled/);
  const wrapper = await navbar.boundingBox();
  const content = await page.locator(".landing-nav").boundingBox();
  expect(wrapper).not.toBeNull();
  expect(content).not.toBeNull();
  expect(wrapper!.x).toBe(0);
  expect(wrapper!.width).toBe(1440);
  expect(content!.width).toBeLessThan(wrapper!.width);
});

test("landing page lists all six features without the demo card", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");

  await expect(page.locator(".feature-row")).toHaveCount(6);
  await expect(page.locator(".feature-rows")).toContainText("Approval Workflow");
  await expect(page.locator(".feature-demo-card")).toHaveCount(0);
  await expect(page.locator(".feature-stage")).toHaveCount(0);
  const desktopColumns = await page.locator(".feature-rows").evaluate((list) => getComputedStyle(list).gridTemplateColumns.split(" ").length);
  expect(desktopColumns).toBe(2);

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileColumns = await page.locator(".feature-rows").evaluate((list) => getComputedStyle(list).gridTemplateColumns.split(" ").length);
  expect(mobileColumns).toBe(1);
});

test("CTA cap sits inside its ring, the action is readable, and footer has no oversized wordmark", async ({ page }) => {
  await page.goto("/");

  const cta = page.locator(".landing-cta");
  const action = cta.getByRole("link", { name: /Get Started/ });
  await expect(action).toBeVisible();
  await expect(action).toHaveCSS("color", "rgb(0, 71, 152)");

  const ring = await cta.locator(".cta-ring").boundingBox();
  const cap = await cta.locator(".cta-cap").boundingBox();
  expect(ring).not.toBeNull();
  expect(cap).not.toBeNull();
  expect(Math.abs((ring!.x + ring!.width / 2) - (cap!.x + cap!.width / 2))).toBeLessThan(2);
  expect(Math.abs((ring!.y + ring!.height / 2) - (cap!.y + cap!.height / 2))).toBeLessThan(2);
  await expect(page.locator("[data-footer-wordmark]")).toHaveCount(0);
});

test("CTA decorative art is hidden on mobile and tablet", async ({ page }) => {
  for (const width of [375, 768, 1023]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(page.locator(".cta-art")).toBeHidden();
    await expect(page.locator(".cta-ring")).toBeHidden();
    await expect(page.locator(".cta-cap")).toBeHidden();
    await expect(page.locator(".landing-cta")).toBeVisible();
    await expect(page.locator(".landing-cta").getByRole("link", { name: /Get Started/ })).toBeVisible();
  }
});

test("final call to action uses the requested blue background", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".landing-cta")).toHaveCSS("background-color", "rgb(0, 71, 152)");
});

test("blue text accents use the requested blue shade", async ({ page }) => {
  await page.goto("/");
  for (const selector of [".hero-heading em", ".feature-row .feature-row-icon"]) {
    await expect(page.locator(selector).first()).toHaveCSS("color", "rgb(0, 71, 152)");
  }
});

test("main landing sections use consistent vertical spacing", async ({ page }) => {
  for (const viewport of [
    { width: 1440, height: 900, expected: "80px" },
    { width: 390, height: 844, expected: "64px" },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/");
    const sectionPadding = await page.locator(".landing-features, .landing-roles, .workflow-section, .landing-faq")
      .evaluateAll((sections) => sections.map((section) => getComputedStyle(section).paddingBlockStart));
    expect(new Set(sectionPadding)).toEqual(new Set([viewport.expected]));
  }
});

test("hero uses the provided illustration without stretching or dashboard artwork", async ({ page }) => {
  await page.goto("/");
  const image = page.getByRole("img", { name: "An instructor and intern shaking hands." });
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute("src", /hero-section\.webp/);
  await expect(page.locator(".hero-dashboard, .hero-orbits, .hero-progress-ring")).toHaveCount(0);
  const dimensions = await image.evaluate((element) => {
    const imageElement = element as HTMLImageElement;
    return {
      naturalWidth: imageElement.naturalWidth,
      naturalHeight: imageElement.naturalHeight,
      renderedWidth: element.clientWidth,
      renderedHeight: element.clientHeight,
    };
  });
  expect(dimensions.naturalWidth).toBeGreaterThan(0);
  expect(Math.abs(dimensions.renderedWidth / dimensions.renderedHeight - dimensions.naturalWidth / dimensions.naturalHeight))
    .toBeLessThan(0.01);
});

test("landing action buttons use the requested blue and icons are rendered as SVGs", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".landing-button--primary").first()).toHaveCSS("background-color", "rgb(0, 71, 152)");
  await expect(page.locator(".role-tab.is-active")).toHaveCSS("background-color", "rgb(0, 71, 152)");
  await expect(page.locator(".faq-chevron")).toHaveCount(4);
  await expect(page.locator(".benefit-icon svg")).toHaveCount(3);
  await expect(page.locator(".footer-social-icons svg")).toHaveCount(4);
});

test("role switch is keyboard accessible and updates its selected panel", async ({ page }) => {
  await page.goto("/");
  const internTab = page.getByRole("tab", { name: "For Interns" });
  const instructorTab = page.getByRole("tab", { name: "For Instructors" });
  await expect(internTab).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".role-art img")).toHaveAttribute("src", /student\.jpg/);
  await internTab.focus();
  await page.keyboard.press("ArrowRight");
  await expect(instructorTab).toBeFocused();
  await expect(instructorTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel")).toContainText("Approve or reject submissions");
  await expect(page.locator(".role-art img")).toHaveAttribute("src", /instructor\.jpg/);
});

test("role tab content remains visible through repeated switches", async ({ page }) => {
  await page.goto("/");
  const roleCard = page.getByRole("tabpanel");
  for (const role of ["Interns", "Instructors", "Interns", "Instructors"]) {
    const tab = page.getByRole("tab", { name: `For ${role}` });
    await tab.click();
    expect(await roleCard.evaluate((card) => getComputedStyle(card).position)).toBe("static");
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await expect(roleCard.getByRole("heading", { name: `For ${role}` })).toBeVisible();
    await expect(roleCard.getByRole("link")).toHaveAccessibleName(
      role === "Interns" ? "Get started as an intern" : "Sign in as an instructor",
    );
    await expect(roleCard.locator("li")).toHaveCount(4);
    await expect(roleCard.locator("img")).toBeVisible();
    await expect(roleCard.getByRole("link")).toHaveAttribute("href", role === "Interns" ? "/register" : "/login");
  }
  await page.waitForTimeout(800);
  await expect(roleCard).toHaveCSS("visibility", "visible");
  await expect(roleCard).toHaveCSS("opacity", "1");
});

for (const viewport of [
  { name: "mobile", width: 375, height: 812 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1440, height: 900 },
]) {
  test(`landing page fits the ${viewport.name} viewport`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/");
    if (viewport.width < 1024) {
      await expect(page.locator(".landing-nav-links")).toBeHidden();
      await expect(page.locator(".landing-nav-cta")).toBeHidden();
      await page.getByRole("button", { name: "Open navigation menu" }).click();
      const mobileMenu = page.locator(".landing-mobile-menu");
      await expect(mobileMenu.getByRole("link")).toHaveCount(3);
      await expect(mobileMenu.getByRole("link", { name: "Home" })).toHaveCSS("min-height", "44px");
      await expect(mobileMenu.getByRole("link", { name: "Login" })).toBeVisible();
      await expect(mobileMenu.getByRole("link", { name: "Register" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Features" })).toHaveCount(0);
    } else {
      await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Home", exact: true })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Login", exact: true })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Register", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Open navigation menu" })).toBeHidden();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
}

test("reduced motion keeps the landing content and actions available", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Get Started as Intern" })).toBeVisible();
  await expect(page.locator(".faq-item").first().locator("summary")).toHaveAttribute("aria-expanded", "false");
});

test("login and registration retain their existing public navigation", async ({ page }) => {
  for (const route of ["/login", "/register"]) {
    await page.goto(route);
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    await expect(nav).toBeVisible();
    await expect(nav.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("href", "/");
    await expect(nav.getByRole("link", { name: "Login", exact: true })).toHaveAttribute("href", "/login");
    await expect(nav.getByRole("link", { name: "Register", exact: true })).toHaveAttribute("href", "/register");
  }
});
