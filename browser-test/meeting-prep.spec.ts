import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

async function openBrief(page: Page, cert = "3389") {
  await page.goto("/");
  await page.getByLabel("Bank name or FDIC certificate").fill(cert);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(`^Confirm .*, certificate ${cert}$`) }).click();
  const panel = page.getByRole("region", { name: "Meeting preparation" });
  await expect(panel).toBeVisible();
  return panel;
}

test("meeting prep is explicit and both mocked engagement templates show separate cited sections", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", request => {
    if (request.url().includes("/api/meeting-prep?")) requests.push(request.url());
  });
  const panel = await openBrief(page);
  const generate = panel.getByRole("button", { name: "Generate Meeting Prep" });
  await expect(panel.getByText("General Discovery · Mocked preview")).toBeVisible();
  expect(requests).toHaveLength(0);

  await generate.click();
  await expect(panel.getByText(/How did management decide how much loan growth/)).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Potential explanations" })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Document requests" })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Further research" })).toBeVisible();
  await panel.getByText("Evidence", { exact: false }).filter({ hasText: /for this item/ }).first().click();
  await expect(panel.getByRole("link", { name: "BankFind records" }).first()).toBeVisible();
  await expect(page.getByRole("table", { name: "Balance sheet" })).toBeVisible();
  if (process.env.M4_CAPTURE === "1") await panel.screenshot({ path: "docs/screenshots/m4-general-discovery.png" });

  await page.getByLabel("Engagement focus").selectOption("credit-risk-review");
  await expect(panel.getByText(/How did management decide how much loan growth/)).toHaveCount(0);
  expect(requests).toHaveLength(1);
  await generate.click();
  await expect(panel.getByText(/Which loan segments accounted/)).toBeVisible();
  expect(requests).toHaveLength(2);
  expect(requests[1]).toContain("engagement=credit-risk-review");
  await panel.getByText("Generation details").click();
  await expect(panel.getByText(/Mocked run.*meeting-prep-v3/)).toBeVisible();
  if (process.env.M4_CAPTURE === "1") await panel.screenshot({ path: "docs/screenshots/m4-credit-risk-review.png" });
});

test("sparse evidence abstains and leaves the brief available", async ({ page }) => {
  const panel = await openBrief(page, "999999999");
  await panel.getByRole("button", { name: "Generate Meeting Prep" }).click();
  await expect(panel.getByRole("status")).toContainText("insufficient evidence");
  await expect(panel.getByRole("heading", { name: "Management questions" })).toHaveCount(0);
  await expect(page.getByRole("table", { name: "Balance sheet" })).toBeVisible();
  await panel.getByText("Generation details").click();
  await expect(panel.getByText(/0 calls/)).toBeVisible();
});

for (const [code, message] of [
  ["invalid-evidence", "The provider returned invalid evidence."],
  ["invalid-output", "Meeting prep did not pass validation."],
  ["provider", "The meeting-prep provider is unavailable. You can try again."],
]) {
  test(`${code} leaves a usable factual brief and permits retry`, async ({ page }) => {
    await page.route("**/api/meeting-prep?*", route => route.fulfill({ status: 502, json: { error: { code, message } } }), { times: 1 });
    const panel = await openBrief(page);
    const generate = panel.getByRole("button", { name: "Generate Meeting Prep" });
    await generate.click();
    await expect(panel.getByRole("alert")).toHaveText(message ?? "");
    await expect(page.getByRole("table", { name: "Balance sheet" })).toBeVisible();
    await generate.click();
    await expect(panel.getByRole("heading", { name: "Management questions" })).toBeVisible();
  });
}

test("a stale response requires an explicit brief refresh", async ({ page }) => {
  await page.route("**/api/meeting-prep?*", async route => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, snapshotId: "different" } });
  }, { times: 1 });
  const panel = await openBrief(page);
  const generate = panel.getByRole("button", { name: "Generate Meeting Prep" });
  await generate.click();
  await expect(panel.getByRole("alert")).toContainText("different brief");
  await expect(panel.getByRole("heading", { name: "Management questions" })).toHaveCount(0);
  await expect(generate).toBeDisabled();
  await panel.getByRole("button", { name: "Refresh brief" }).click();
  await expect(generate).toBeEnabled();
  await expect(page.getByRole("table", { name: "Balance sheet" })).toBeVisible();
});

test("switching engagements discards an outstanding response and retains the facts", async ({ page }) => {
  let release!: () => void;
  const delay = new Promise<void>(resolve => { release = resolve; });
  let waiting!: () => void;
  const started = new Promise<void>(resolve => { waiting = resolve; });
  await page.route("**/api/meeting-prep?*", async route => {
    const response = await route.fetch();
    waiting();
    await delay;
    await route.fulfill({ response }).catch(() => {});
  }, { times: 1 });
  const panel = await openBrief(page);
  await panel.getByRole("button", { name: "Generate Meeting Prep" }).click();
  await started;
  await expect(panel.getByRole("status")).toContainText("Preparing evidence-linked");
  await expect(panel.getByRole("button", { name: "Generating…" })).toBeDisabled();
  await page.getByLabel("Engagement focus").selectOption("credit-risk-review");
  release();
  await expect(panel.getByText("Credit Risk Review · Mocked preview")).toBeVisible();
  await expect(panel.getByText(/How did management decide how much loan growth/)).toHaveCount(0);
  await panel.getByRole("button", { name: "Generate Meeting Prep" }).click();
  await expect(panel.getByText(/Which loan segments accounted/)).toBeVisible();
});

test("a failed stale refresh keeps the original factual brief and engagement visible", async ({ page }) => {
  const panel = await openBrief(page);
  await page.getByLabel("Engagement focus").selectOption("credit-risk-review");
  await page.route("**/api/meeting-prep?*", route => route.fulfill({
    status: 409, json: { error: { code: "stale", message: "The underlying brief changed." } },
  }), { times: 1 });
  await panel.getByRole("button", { name: "Generate Meeting Prep" }).click();
  await expect(panel.getByRole("alert")).toContainText("underlying brief changed");
  await page.route("**/api/brief?*", route => route.fulfill({ status: 502, json: { error: { message: "Failed to refresh" } } }), { times: 1 });
  await panel.getByRole("button", { name: "Refresh brief" }).click();
  await expect(panel.getByRole("alert")).toContainText("previously loaded facts");
  await expect(page.getByRole("table", { name: "Balance sheet" })).toBeVisible();
  await expect(page.getByLabel("Engagement focus")).toHaveValue("credit-risk-review");
  await panel.getByRole("button", { name: "Refresh brief" }).click();
  await expect(panel.getByRole("button", { name: "Generate Meeting Prep" })).toBeEnabled();
  await expect(page.getByLabel("Engagement focus")).toHaveValue("credit-risk-review");
});
