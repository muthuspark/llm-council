import { openOptions } from "./options";
import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import process from "node:process";
const root = fileURLToPath(new URL("../../", import.meta.url));
let server;
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  server = spawn(
    `${root}.venv/bin/python`,
    ["tests/serve_reality_e2e.py", "8013"],
    { cwd: root, stdio: "pipe" },
  );
  server.stderr.on("data", (data) => process.stderr.write(data));
  await expect
    .poll(async () => {
      try {
        return (await fetch("http://127.0.0.1:8013/")).status;
      } catch {
        return 0;
      }
    })
    .toBe(200);
});
test.afterAll(() => server?.kill());
test.beforeEach(async ({ page }) => {
  await fetch("http://127.0.0.1:8013/qa/state", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ offline: false, slow: false }),
  });
  await page.route("http://localhost:8001/**", (route) =>
    route.continue({
      url: route
        .request()
        .url()
        .replace("http://localhost:8001", "http://127.0.0.1:8013"),
    }),
  );
  await page.goto("/");
  await openOptions(page);
  await page.getByText("Evidence brief", { exact: false }).first().click();
});
async function openBrief(page) {
  await openOptions(page);
  await expect(page.locator(".evidence-brief > summary")).toBeVisible();
  if ((await page.locator(".evidence-brief").getAttribute("open")) === null)
    await page.locator(".evidence-brief > summary").click();
  await expect(page.getByLabel("Source name", { exact: true })).toBeVisible();
}
async function source(page, title, text) {
  await page.getByLabel("Source name", { exact: true }).fill(title);
  await page.getByLabel("Source text", { exact: true }).fill(text);
  await page.getByRole("button", { name: "Save source", exact: true }).click();
  // The first save creates a conversation and remounts the scoped brief.
  await openBrief(page);
  await expect(
    page.locator(".brief-source summary").filter({ hasText: title }),
  ).toBeVisible();
}
test("real API: conflicting brief, citation navigation, expert comparison, immutable removal, export", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await source(page, "Requirements", "Must work offline.\nBudget is limited.");
  await source(page, "Proposal", "Use an online service.");
  await page
    .getByLabel("Ask the council a question", { exact: true })
    .fill("Which proposal should we choose?");
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(
    page.getByRole("heading", { name: "Grounded recommendation" }),
  ).toBeVisible();
  await expect(page.getByText(/Unresolved citations:/)).toContainText(
    "[S99:L1]",
  );
  const answer = page.locator("#answer-1");
  await answer.getByRole("link", { name: "S1:L2", exact: true }).click();
  await expect(page.locator("#evidence-1-S1-L2")).toBeFocused();
  await expect(page.locator("#evidence-1-S1-L2")).toContainText(
    "Budget is limited.",
  );
  await answer.getByRole("tab", { name: "Perspectives" }).click();
  await answer.getByRole("button", { name: "Compare all answers" }).click();
  await expect(answer.locator(".individual-answer")).toHaveCount(4);
  await page.getByRole("button", { name: "Remove S1: Requirements" }).click();
  await expect(
    page.locator(".brief-source summary").filter({ hasText: "Requirements" }),
  ).toHaveCount(0);
  await page.reload();
  await expect(
    page
      .locator("#answer-1 .source-record")
      .filter({ hasText: "Requirements" }),
  ).toHaveCount(1);
  await page
    .locator("#answer-1")
    .getByRole("link", { name: "S1:L2", exact: true })
    .click();
  await expect(page.locator("#evidence-1-S1-L2")).toContainText(
    "Budget is limited.",
  );
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export conversation" }).click();
  const stream = await (await download).createReadStream();
  let content = "";
  for await (const chunk of stream) content += chunk;
  expect(content).toContain("Evidence snapshot: S1");
  expect(content).toContain("L2: Budget is limited.");
  await page.screenshot({ path: "/tmp/council-evidence-desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      page
        .locator(".sidebar")
        .evaluate((el) => el.getBoundingClientRect().right),
    )
    .toBeLessThanOrEqual(0);
  await page.screenshot({ path: "/tmp/council-evidence-phone.png" });
  expect(errors).toEqual([]);
});
test("failed first save, draft recovery, retry, offline and responsive layout", async ({
  page,
}) => {
  await page
    .getByLabel("Source name", { exact: true })
    .fill("Persistent draft");
  await page
    .getByLabel("Source text", { exact: true })
    .fill("x".repeat(500) + "\nUnicode नमस्ते <script>alert(1)</script>");
  await page.reload();
  await openBrief(page);
  await expect(page.getByLabel("Source name", { exact: true })).toHaveValue(
    "Persistent draft",
  );
  await page.route(
    "**/sources",
    (route) =>
      route.fulfill({ status: 503, json: { detail: "Cannot save right now" } }),
    { times: 1 },
  );
  await page.getByRole("button", { name: "Save source", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Cannot save right now");
  await expect(page.getByLabel("Source name", { exact: true })).toHaveValue(
    "Persistent draft",
  );
  await page.getByRole("button", { name: "Save source", exact: true }).click();
  await openBrief(page);
  await expect(page.locator(".brief-source")).toHaveCount(1);
  await page.locator(".brief-source summary").click();
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await fetch("http://127.0.0.1:8013/qa/state", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ offline: true }),
  });
  await page.reload();
  await openBrief(page);
  await source(page, "Offline record", "Saved without inference.");
  await expect(
    page.getByRole("button", { name: "Send question to council" }),
  ).toBeDisabled();
});

test("stopping an evidence-backed run preserves sources and permits retry", async ({
  page,
}) => {
  await source(page, "Requirements", "Must work offline.\nBudget is limited.");
  await fetch("http://127.0.0.1:8013/qa/state", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ slow: true }),
  });
  await page
    .getByLabel("Ask the council a question", { exact: true })
    .fill("Should we use the hosted proposal?");
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(
    page.getByRole("button", { name: "Stop council" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Remove S1: Requirements" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Stop council" }).click();
  await expect(page.getByText("Stopped", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator("#answer-1 .source-record summary")).toContainText(
    "Requirements",
  );
  await expect(page.locator(".brief-source")).toHaveCount(1);
  await fetch("http://127.0.0.1:8013/qa/state", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ slow: false }),
  });
  await page
    .getByLabel("Ask a follow-up question", { exact: true })
    .fill("Try again against the saved requirements.");
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(
    page
      .locator("#answer-3")
      .getByRole("heading", { name: "Grounded recommendation" }),
  ).toBeVisible();
  await page
    .locator("#answer-3")
    .getByRole("link", { name: 'S1:L1: "Must work offline."', exact: true })
    .click();
  await expect(page.locator("#evidence-3-S1-L1")).toBeFocused();
});
