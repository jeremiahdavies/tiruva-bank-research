import { expect, test } from "@playwright/test";
import type { BriefResponse, MeetingResponse } from "../src/worker.js";

test("public search stays factual and recorded evidence renders only on a matching frozen brief", async ({ page, request }) => {
  const frozen = await (await request.get("/api/brief?cert=3389")).json() as BriefResponse;
  async function simulateRecording(engagement: MeetingResponse["engagement"]) {
    const response = await request.post(`/api/meeting-prep?cert=3389&snapshot=${frozen.snapshotId}&engagement=${engagement}`);
    expect(response.ok()).toBeTruthy();
    const draft = await response.json() as MeetingResponse;
    // Test payload only. No production catalog entries or OpenAI requests are used.
    return { ...draft, telemetry: { ...draft.telemetry, mode: "live" as const } };
  }
  const general = await simulateRecording("general-discovery");
  const credit = await simulateRecording("credit-risk-review");
  let mismatch = false;
  await page.route("**/api/examples", route => route.fulfill({ json: {
    examples: [{ certificate: "3389", name: "PointBank", reportingDate: "20260930", engagements: [general.engagement, credit.engagement] }],
  } }));
  await page.route("**/api/examples?cert=3389", route => route.fulfill({ json: {
    ...frozen, meetingPrepMode: "recorded", recordedMeetingPrep: {
      "general-discovery": mismatch ? { ...general, snapshotId: "wrong" } : general,
      "credit-risk-review": credit,
    },
  } }));
  await page.route("**/api/brief?cert=3389", route => route.fulfill({ json: { ...frozen, meetingPrepMode: "public" } }));
  const observedPosts: string[] = [];
  page.on("request", call => { if (call.method() === "POST") observedPosts.push(call.url()); });
  await page.goto("/");
  const openExample = page.getByRole("button", { name: "Open recorded PointBank example" });
  await openExample.click();
  const panel = page.getByRole("region", { name: "Meeting preparation" });
  await expect(page.getByText("Recorded example · Frozen public data")).toBeVisible();
  await expect(panel.getByText("General Discovery · Recorded AI output from frozen data")).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Management questions" })).toBeVisible();
  await panel.getByText(/Evidence for this item/).first().click();
  await expect(panel.getByRole("link", { name: "BankFind records" }).first()).toBeVisible();
  await page.getByLabel("Engagement focus").selectOption("credit-risk-review");
  await expect(panel.getByText(/Which loan segments accounted/)).toBeVisible();
  await expect(panel.getByRole("button", { name: "Generate Meeting Prep" })).toHaveCount(0);

  await page.getByRole("button", { name: "Institution search" }).click();
  mismatch = true;
  await openExample.click();
  await expect(panel.getByText("No reviewed recording for this engagement.")).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Management questions" })).toHaveCount(0);

  await page.getByRole("button", { name: "Institution search" }).click();
  await page.getByLabel("Bank name or FDIC certificate").fill("3389");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("button", { name: "Confirm PointBank, certificate 3389" }).click();
  await expect(panel.getByText("General Discovery · Factual brief")).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Management questions" })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Generate Meeting Prep" })).toHaveCount(0);
  expect(observedPosts).toEqual([]);
});
