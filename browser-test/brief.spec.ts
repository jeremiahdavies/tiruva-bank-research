import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

async function search(page: Page, query: string, state?: string) {
  await page.getByLabel("Bank name or FDIC certificate").fill(query);
  if (state) await page.getByLabel("State or territory").selectOption(state);
  await page.getByRole("button", { name: "Search", exact: true }).click();
}

async function confirm(page: Page, certificate: string) {
  await page.getByRole("button", { name: new RegExp(`^Confirm .*, certificate ${certificate}$`) }).click();
}

test("name search, explicit confirmation, tables, date, details and source provenance", async ({ page }) => {
  const errors: string[] = [];
  const briefRequests: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => {
    if (request.url().includes("/api/brief?")) briefRequests.push(request.url());
  });
  await page.goto("/");
  await search(page, "PointBank", "TX");
  await expect(page.getByRole("heading", { name: "1 match for “PointBank”" })).toBeVisible();
  await expect(page.getByText("Pilot Point, TX · FDIC CERT 3389")).toBeVisible();
  expect(briefRequests).toHaveLength(0);
  if (process.env.BRIEF_CAPTURE === "1") await page.screenshot({ path: "docs/screenshots/m2-search.png" });

  await confirm(page, "3389");
  await expect(page.getByRole("heading", { level: 1, name: "Pointbank" })).toBeFocused();
  expect(briefRequests).toHaveLength(1);
  await expect(page.getByText("September 30, 2026", { exact: true })).toBeVisible();
  await expect(page.getByText("PILOT POINT BCORP INC ESOP")).toBeVisible();
  await expect(page.getByText("844567", { exact: true })).toBeVisible();
  for (const group of ["Balance sheet", "Capital", "Asset quality", "Earnings", "Funding", "Loan portfolio"]) {
    await expect(page.getByRole("table", { name: group, exact: true })).toBeVisible();
  }
  const balance = page.getByRole("table", { name: "Balance sheet" });
  await expect(balance.getByRole("cell", { name: "1,163.63", exact: true })).toBeVisible();
  await expect(balance.getByRole("cell", { name: "+10.97%", exact: true })).toBeVisible();
  await expect(balance.getByRole("cell", { name: "-2.73%", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "View financial records" })).toHaveAttribute(
    "href", /^https:\/\/api\.fdic\.gov\/banks\/financials\?/,
  );
  await expect(page.getByText(/BankFind index risview_/)).toBeVisible();
  if (process.env.BRIEF_CAPTURE === "1") await page.screenshot({ path: "docs/screenshots/m2-pointbank.png", fullPage: true });

  const detail = page.getByRole("button", { name: "Definition for Total assets, quarter end" });
  await detail.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Total assets" });
  await expect(dialog.getByText("ASSET 1163633", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/current balance ÷ prior balance/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(detail).toBeFocused();
  await page.getByRole("button", { name: "Institution search" }).click();
  await expect(page.getByRole("heading", { name: "Find an institution" })).toBeFocused();
  await expect(page.getByRole("button", { name: /Confirm Pointbank/ })).toBeVisible();
  expect(errors).toEqual([]);
});

for (const fixture of [
  { certificate: "58281", name: "American Riviera Bank", rssd: "3388482", value: "1,474.46" },
  { certificate: "18053", name: "Bank of Hawaii", rssd: "795968", value: "23,785.11" },
  { certificate: "3510", name: "Bank of America, National Association", rssd: "480228", value: "2,657,391.00" },
]) {
  test(`certificate entry renders ${fixture.name}`, async ({ page }) => {
    await page.goto("/");
    await search(page, fixture.certificate);
    await confirm(page, fixture.certificate);
    await expect(page.getByRole("heading", { level: 1, name: fixture.name })).toBeVisible();
    await expect(page.getByText(fixture.rssd, { exact: true })).toBeVisible();
    await expect(page.getByRole("cell", { name: fixture.value, exact: true })).toBeVisible();
    if (fixture.certificate === "58281") {
      const ratio = page.getByRole("row", { name: /Total risk-based capital ratio/ });
      await expect(ratio.getByRole("cell", { name: /Inapplicable.*CBLR elected/ })).toHaveCount(3);
      await expect(page.getByText(/Community Bank Leverage Ratio elected/)).toBeVisible();
    }
  });
}

test("sparse fixture distinguishes missing, invalid, and unverified comparisons", async ({ page }) => {
  await page.goto("/");
  await search(page, "999999999");
  await confirm(page, "999999999");
  await expect(page.getByText("Synthetic fixture", { exact: true })).toBeVisible();
  await expect(page.getByText("No verified holder supplied")).toBeVisible();
  await expect(page.getByText(/June 30, 2026 · No filing returned/)).toBeVisible();
  await expect(page.getByRole("row", { name: /Total assets/ }).getByRole("cell", { name: /Missing.*Comparison quarter/ }))
    .toHaveCount(2);
  await expect(page.getByRole("row", { name: /Tier 1 leverage/ }).getByRole("cell", { name: /Unverified.*Current quarter/ }))
    .toHaveCount(2);
  await expect(page.getByRole("row", { name: /Total risk-based capital/ }).getByRole("cell", { name: /Invalid.*Current quarter/ }))
    .toHaveCount(2);
  await expect(page.getByRole("row", { name: /Agricultural production and other farm loan share/ })
    .getByRole("cell", { name: "0.00%", exact: true })).toBeVisible();
});

test("ambiguous matches can be refined by state, with an explicit empty state", async ({ page }) => {
  await page.goto("/");
  await search(page, "First State Bank");
  await expect(page.getByRole("heading", { name: "2 matches for “First State Bank”" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Confirm First State Bank/ })).toHaveCount(2);
  await search(page, "First State Bank", "TX");
  await expect(page.getByRole("button", { name: "Confirm First State Bank, certificate 1218" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm First State Bank, certificate 12149" })).toHaveCount(0);
  await search(page, "No such institution");
  await expect(page.getByText("No active banks found.", { exact: true })).toBeVisible();
});

test("loading, request failure, retry, and recovery preserve explicit confirmation", async ({ page }) => {
  let finishSearch!: () => void;
  const heldSearch = new Promise<void>(resolve => { finishSearch = resolve; });
  await page.route("**/api/banks?*", async route => {
    await heldSearch;
    await route.fulfill({ status: 502, json: { error: { message: "BankFind institutions timed out." } } });
  }, { times: 1 });
  await page.goto("/");
  await search(page, "3389");
  await expect(page.getByText("Searching BankFind…")).toBeVisible();
  finishSearch();
  await expect(page.getByRole("alert")).toHaveText("BankFind institutions timed out.");
  await search(page, "3389");
  await expect(page.getByRole("button", { name: /Confirm Pointbank/ })).toBeVisible();

  let finishBrief!: () => void;
  const heldBrief = new Promise<void>(resolve => { finishBrief = resolve; });
  await page.route("**/api/brief?*", async route => {
    await heldBrief;
    await route.abort();
  }, { times: 1 });
  await confirm(page, "3389");
  await expect(page.getByText("Loading the factual brief for Pointbank…")).toBeVisible();
  finishBrief();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByRole("button", { name: "Retry brief" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pointbank" })).toBeVisible();
});

test("narrow viewport lays out search and scrolls financial tables without page overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await search(page, "3389");
  await expect(page.getByRole("button", { name: /Confirm Pointbank/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await confirm(page, "3389");
  await expect(page.getByRole("heading", { level: 1, name: "Pointbank" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const table = page.getByRole("region", { name: "Balance sheet financial table" });
  expect(await table.evaluate(node => node.scrollWidth > node.clientWidth)).toBe(true);
  await table.scrollIntoViewIfNeeded();
  await table.focus();
  await table.evaluate(node => { node.scrollLeft = node.scrollWidth; });
  await expect(table.getByRole("cell", { name: "+5.65%", exact: true })).toBeInViewport();
  await page.getByRole("button", { name: "Definition for Total assets, quarter end" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeInViewport();
  expect((await dialog.boundingBox())?.width).toBeLessThan(390);
});

test("Key Developments switches engagement priority in place and opens evidence with the keyboard", async ({ page }) => {
  const briefRequests: string[] = [];
  page.on("request", request => {
    if (request.url().includes("/api/brief?")) briefRequests.push(request.url());
  });
  await page.goto("/");
  await search(page, "3389");
  await confirm(page, "3389");
  const developments = page.getByRole("region", { name: "Key Developments" });
  const general = developments.getByRole("list", { name: "Observations for General Discovery" });
  await expect(general.getByRole("listitem")).toHaveCount(5);
  await expect(general.getByRole("listitem").first()).toContainText("Balance sheet growth");
  await expect(general.getByRole("listitem").first()).toContainText("and total deposits changed -2.73%");
  const funding = general.getByRole("listitem").filter({ hasText: "FHLB advances" });
  await expect(funding).toHaveCount(1);
  await expect(funding.locator(".development-summary").first()).toContainText("to $147.00M");
  await funding.getByRole("button", { name: /Evidence for/ }).click();
  await funding.getByText(/related movements/).click();
  await expect(funding.getByText(/from \$95\.00M to \$0\.00M/)).toBeVisible();
  await funding.getByRole("button", { name: /Evidence for/ }).click();
  const assets = page.getByRole("table", { name: "Balance sheet" }).getByRole("cell", { name: "1,163.63", exact: true });
  await expect(assets).toBeVisible();
  if (process.env.M31_CAPTURE === "1") {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: "docs/screenshots/m31-general-discovery.png", fullPage: false });
  }

  await developments.getByLabel("Engagement focus").selectOption("credit-risk-review");
  const credit = developments.getByRole("list", { name: "Observations for Credit Risk Review" });
  await expect(credit.getByRole("listitem")).toHaveCount(5);
  const first = credit.getByRole("listitem").first();
  await expect(first).toContainText("Asset quality");
  await expect(first.locator(".development-summary").first()).toContainText("Sep 2025 to Sep 2026");
  await expect(first).toContainText("Dec 2025 to Mar 2026");
  await expect(assets).toBeVisible();
  expect(briefRequests).toHaveLength(1);
  if (process.env.M31_CAPTURE === "1") {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: "docs/screenshots/m31-credit-risk-review.png", fullPage: false });
  }
  const evidence = first.getByRole("button", { name: "Evidence for Asset quality" });
  await expect(evidence).toHaveAccessibleName("Evidence for Asset quality");
  const closedBounds = await evidence.boundingBox();
  await evidence.focus();
  await page.keyboard.press("Enter");
  await expect(evidence).toHaveAttribute("aria-expanded", "true");
  expect(await evidence.boundingBox()).toEqual(closedBounds);
  await expect(page.getByRole("img", { name: "Total assets, five-quarter trend" })).toBeVisible();
  await expect(first.getByText("3389:20250930:noncurrentRatio", { exact: true })).toBeVisible();
  await expect(first.getByText("3389:20260930:noncurrentRatio", { exact: true })).toBeVisible();
  await expect(first.locator(".development-evidence").first().getByText(/Increase in noncurrent ratio/)).toBeVisible();
  await expect(first.getByRole("link", { name: "View BankFind financial records" })).toHaveAttribute("href", /^https:\/\/api\.fdic\.gov/);
  await first.getByText(/related movements/).click();
  await expect(first.getByText(/Prior noncurrent balance \/ gross loans/).first()).toBeVisible();
  await expect(first.getByText(/Coverage is sensitive/).first()).toBeVisible();
});

test("Key Developments abstains for missing comparisons in either lens", async ({ page }) => {
  await page.goto("/");
  await search(page, "999999999");
  await confirm(page, "999999999");
  const developments = page.getByRole("region", { name: "Key Developments" });
  await expect(developments.getByRole("status")).toHaveText("No comparable movements met the configured thresholds.");
  await developments.getByLabel("Engagement focus").selectOption("credit-risk-review");
  await expect(developments.getByRole("status")).toBeVisible();
  await expect(developments.getByRole("list")).toHaveCount(0);
});

test("refresh restores the bank, engagement, expanded evidence and reading position in this tab", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await search(page, "3389");
  await confirm(page, "3389");
  await page.getByLabel("Engagement focus").selectOption("credit-risk-review");
  const evidence = page.getByRole("button", { name: "Evidence for Asset quality" });
  await evidence.click();
  const table = page.getByRole("region", { name: "Balance sheet financial table" });
  const horizontal = await table.evaluate(node => {
    node.scrollLeft = node.scrollWidth;
    return node.scrollLeft;
  });
  expect(horizontal).toBeGreaterThan(0);
  const vertical = await page.locator("#key-developments").evaluate(node => {
    window.scrollTo({ top: node.getBoundingClientRect().top + window.scrollY + 120, behavior: "instant" });
    return window.scrollY;
  });
  expect(vertical).toBeGreaterThan(0);

  const [brief] = await Promise.all([
    page.waitForResponse(response => response.url().includes("/api/brief?cert=3389")),
    page.reload(),
  ]);
  expect(brief.ok()).toBe(true);
  await expect(page.getByLabel("Engagement focus")).toHaveValue("credit-risk-review");
  await expect(evidence).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(vertical, 0);
  expect(await table.evaluate(node => node.scrollLeft)).toBe(horizontal);

  await page.getByRole("button", { name: "Institution search" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Find an institution" })).toBeVisible();
});
