import { openOptions } from "./options";
import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
const base = "http://127.0.0.1:8028";
let server;
const configure = (state) => fetch(`${base}/qa/state`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state) });
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  server = spawn(`${root}.venv/bin/python`, ["tests/serve_decision_e2e.py", "8028"], { cwd: root, stdio: "pipe" });
  await expect.poll(async () => { try { return (await fetch(`${base}/`)).status; } catch { return 0; } }).toBe(200);
});
test.afterAll(() => server?.kill());
test.beforeEach(async ({ page }) => {
  await configure({ mode: "alignment", offline: false, slow: false });
  await page.route("http://localhost:8001/**", (route) => route.continue({ url: route.request().url().replace("http://localhost:8001", base) }));
  await page.goto("/");
});
async function create(page, { minimum = false, four = false } = {}) {
  await openOptions(page);
  await page.getByRole("button", { name: "Compare options", exact: true }).click();
  const options = four ? ["Keep current tool", "Build in-house", "Hybrid pilot", "Legacy rebuild"] : ["Keep current tool", "Build in-house"];
  for (let i = 0; i < options.length; i++) {
    if (i > 1) await page.getByRole("button", { name: "Add option", exact: true }).click();
    await page.getByLabel(`Option ${i + 1}`, { exact: true }).fill(options[i]);
  }
  await page.getByLabel("Criterion 1", { exact: true }).fill("Affordability");
  await page.getByLabel("Criterion 2", { exact: true }).fill("Flexibility");
  if (minimum) await page.getByLabel("Required minimum for criterion 1", { exact: true }).selectOption("4");
  await page.getByLabel("Ask the council a question", { exact: true }).fill("Compare a cheap rigid tool, expensive flexible build, balanced hybrid pilot, and inferior legacy rebuild. Evaluate affordability and flexibility.");
  await page.getByRole("button", { name: "Send question to council" }).click();
  const alignment = page.getByRole("region", { name: /^Decision Alignment(?:, .+)?$/ }).first();
  await alignment.getByRole("button", { name: "Align stakeholder priorities" }).click();
  await alignment.getByLabel("Stakeholder 1 name").fill("Finance");
  await alignment.getByLabel("Stakeholder 2 name").fill("Product");
  await alignment.getByLabel("Stakeholder 1 Affordability priority").fill("10");
  await alignment.getByLabel("Stakeholder 1 Flexibility priority").fill("0");
  await alignment.getByLabel("Stakeholder 2 Affordability priority").fill("0");
  await alignment.getByLabel("Stakeholder 2 Flexibility priority").fill("10");
  return alignment;
}

test("complete alignment: independent experts, balanced compromise, saved priorities, exports, reload and mobile", async ({ page }) => {
  const errors = [], failures = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) failures.push(r.url()); });
  const a = await create(page, { four: true });
  await expect(a.getByLabel("Alignment outcome")).toContainText("Smallest largest sacrifice: Hybrid pilot.");
  await expect(a.getByRole("row").filter({ hasText: "Hybrid pilot" })).toContainText("Sacrifice 2.00");
  await expect(a.getByRole("row").filter({ hasText: "Legacy rebuild" })).toContainText("Dominated");
  const lab = page.getByRole("region", { name: /^Decision Lab(?:, .+)?$/ }).first();
  await lab.getByLabel("Affordability priority").fill("0");
  await lab.getByLabel("Assessment view").selectOption("skeptic");
  await expect(a.getByLabel("Alignment outcome")).toContainText("Hybrid pilot");
  await a.getByRole("button", { name: "Save alignment", exact: true }).click();
  await expect(a.getByText(/Alignment saved with this comparison/)).toBeVisible();
  await page.reload();
  await expect(a.getByLabel("Stakeholder 1 name")).toHaveValue("Finance");
  await expect(a.getByText(/Saved revision 1/)).toBeVisible();
  await a.getByLabel("Stakeholder 2 Affordability priority").fill("10");
  await a.getByLabel("Stakeholder 2 Flexibility priority").fill("0");
  await expect(a.getByLabel("Alignment outcome")).toContainText("Shared best fit: Keep current tool.");
  await a.getByRole("button", { name: "Restore saved alignment" }).click();
  await expect(a.getByLabel("Alignment outcome")).toContainText("Hybrid pilot");
  const downloadEvent = page.waitForEvent("download");
  await a.getByRole("button", { name: "Export alignment", exact: true }).click();
  const stream = await (await downloadEvent).createReadStream();
  let body = ""; for await (const chunk of stream) body += chunk;
  const record = JSON.parse(body);
  expect(record.unsaved_changes).toBe(false);
  expect(record.result.compromises).toEqual(["Hybrid pilot"]);
  expect(record.assessments[0].ratings.o1_c1.score).toBe(5);
  expect(record.brief.criteria[0].weight).toBe(5);
  const conversationDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export conversation" }).click();
  const markdownStream = await (await conversationDownload).createReadStream();
  let markdown = ""; for await (const chunk of markdownStream) markdown += chunk;
  expect(markdown).toContain("Stakeholder alignment: saved priorities");
  expect(markdown).toContain('"name": "Finance"');
  expect(markdown).toContain("equal-stakeholder-minimax-regret-v1");
  // Original expert and review tabs still work with alignment saved.
  const result = page.locator(".council-result").first();
  await result.getByRole("tab", { name: /^Perspectives/ }).click();
  await expect(result.locator(".individual-answer")).toBeVisible();
  await result.getByRole("tab", { name: /^How they compared/ }).click();
  await expect(result.getByText(/Both assessments expose/).first()).toBeVisible();
  await result.getByRole("tab", { name: "Answer", exact: true }).click();
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await a.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-alignment-desktop.png" });
  await page.getByRole("button", { name: /Switch to dark theme/ }).click();
  await a.getByRole("button", { name: "Add stakeholder", exact: true }).evaluate((el) =>
    Promise.all(el.getAnimations().map((animation) => animation.finished)));
  await page.screenshot({ path: "/tmp/council-alignment-dark.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.locator(".sidebar").evaluate((el) => el.getBoundingClientRect().right)).toBeLessThanOrEqual(0);
  await a.getByLabel("Alignment outcome").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-alignment-phone.png" });
  expect(errors).toEqual([]); expect(failures).toEqual([]);
});

test("invalid priorities, retained drafts, failed save, offline retry and stale write protection", async ({ page }) => {
  const a = await create(page);
  await a.getByLabel("Stakeholder 2 name").fill(" finance ");
  await expect(a.getByRole("button", { name: "Save alignment", exact: true })).toBeDisabled();
  await a.getByLabel("Stakeholder 2 name").fill("Product");
  await a.getByLabel("Stakeholder 1 Affordability priority").fill("0");
  await expect(a.getByRole("button", { name: "Save alignment", exact: true })).toBeDisabled();
  await a.getByLabel("Stakeholder 1 Affordability priority").fill("10");
  await page.reload();
  await a.getByRole("button", { name: "Align stakeholder priorities" }).click();
  await expect(a.getByLabel("Stakeholder 1 name")).toHaveValue("Finance");
  await page.route("**/api/conversations/*/alignment", (route) => route.fulfill({ status: 503, json: { detail: "Temporary save failure" } }));
  await a.getByRole("button", { name: "Save alignment", exact: true }).click();
  await expect(a.getByRole("alert")).toHaveText("Temporary save failure");
  await page.unroute("**/api/conversations/*/alignment");
  await configure({ offline: true });
  await a.getByRole("button", { name: "Save alignment", exact: true }).click();
  await expect(a.getByText(/Saved revision 1/)).toBeVisible();
  // Find this record through the real API rather than assuming a storage key.
  const conversations = await (await fetch(`${base}/api/conversations`)).json();
  const current = conversations[0].id;
  const remote = await fetch(`${base}/api/conversations/${current}/alignment`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      source_index: 1, expected_revision: 1,
      profiles: [{ name: "CFO", weights: [10, 0] }, { name: "Product", weights: [0, 10] }],
    }),
  });
  expect(remote.status).toBe(200);
  await a.getByLabel("Stakeholder 1 name").fill("Finance draft");
  await a.getByRole("button", { name: "Save alignment", exact: true }).click();
  await expect(a.getByRole("alert")).toContainText("Another tab saved this alignment");
  await page.reload();
  await expect(a.getByLabel("Stakeholder 1 name")).toHaveValue("Finance draft");
  await expect(a.getByText(/Saved revision 2/)).toBeVisible();
  await a.getByRole("button", { name: "Restore saved alignment" }).click();
  await expect(a.getByLabel("Stakeholder 1 name")).toHaveValue("CFO");
  for (let i = 0; i < 4; i++) await a.getByRole("button", { name: "Add stakeholder", exact: true }).click();
  await expect(a.getByRole("button", { name: "Add stakeholder", exact: true })).toBeDisabled();
  for (let i = 3; i <= 6; i++) await a.getByLabel(`Stakeholder ${i} name`).fill(`Reviewer ${i}`);
  await a.getByRole("button", { name: "Save alignment", exact: true }).click();
  await expect(a.getByText(/Saved revision 3/)).toBeVisible();
  await page.setViewportSize({ width: 320, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1440, height: 900 });

  await a.getByRole("button", { name: "Remove stakeholder 6", exact: true }).click();
  await expect(a.getByRole("button", { name: "Add stakeholder", exact: true })).toBeEnabled();
});

test("unknowns and missing experts withhold compromise; zero-priority requirements still block", async ({ page }) => {
  await configure({ mode: "unknown" });
  let a = await create(page);
  await expect(a.getByLabel("Alignment outcome")).toContainText("No defensible compromise");
  await expect(a.getByRole("row").filter({ hasText: "Keep current tool" })).toContainText("0.00–5.00");
  await page.getByRole("button", { name: /^New conversation/ }).click();
  await configure({ mode: "partial" });
  a = await create(page, { minimum: true });
  await expect(a.getByLabel("Alignment outcome")).toContainText("No defensible compromise");
  await expect(a.getByText(/Missing expert assessments:/)).toBeVisible();
  await page.getByRole("button", { name: /^New conversation/ }).click();
  await configure({ mode: "alignment" });
  a = await create(page, { minimum: true });
  await expect(a.getByLabel("Alignment outcome")).toContainText("Shared best fit: Keep current tool.");
  await expect(a.getByRole("row").filter({ hasText: "Build in-house" })).toContainText("Below required minimum");
});
