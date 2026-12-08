import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const route of ["/", "/login", "/register"]) {
  test(`${route} passes WCAG accessibility checks`, async ({ page }) => {
    await page.goto(route);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();

    expect(
      results.violations.map(({ id, impact, description, nodes }) => ({
        id,
        impact,
        description,
        elements: nodes.map(({ target }) => target),
      })),
    ).toEqual([]);
  });
}

for (const route of ["/", "/login", "/register"]) {
  test(`${route} has no broken internal links or image and stylesheet assets`, async ({ page, baseURL }) => {
    const failedAssets: string[] = [];
    page.on("response", (response) => {
      const type = response.request().resourceType();
      if ((type === "image" || type === "stylesheet") && !response.ok()) failedAssets.push(response.url());
    });

    await page.goto(route);
    const hrefs = await page.locator("a[href]").evaluateAll((anchors) =>
      anchors.map((anchor) => (anchor as HTMLAnchorElement).href),
    );
    const baseOrigin = new URL(baseURL!).origin;
    const internalUrls = [...new Set(hrefs)]
      .map((href) => new URL(href))
      .filter((url) => url.origin === baseOrigin && !url.pathname.startsWith("/api/"))
      .map((url) => {
        url.hash = "";
        return url.href;
      });

    const brokenLinks: string[] = [];
    for (const url of new Set(internalUrls)) {
      const response = await page.request.get(url);
      if (!response.ok()) brokenLinks.push(`${response.status()} ${url}`);
    }

    expect(brokenLinks).toEqual([]);
    expect(failedAssets).toEqual([]);
  });
}
