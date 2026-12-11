import { openOptions } from "./options";
import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
const base = "http://127.0.0.1:8032";
let server;
const configure = state => fetch(`${base}/qa/state`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state) });
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  server = spawn(`${root}.venv/bin/python`, ["tests/serve_decision_e2e.py", "8032"], { cwd: root, stdio: "pipe" });
  await expect.poll(async () => { try { return (await fetch(`${base}/`)).status; } catch { return 0; } }).toBe(200);
});
test.afterAll(() => server?.kill());
test.beforeEach(async ({ page }) => {
  await configure({ mode: "normal", offline: false, slow: false });
  await page.route("http://localhost:8001/**", route => route.continue({ url: route.request().url().replace("http://localhost:8001", base) }));
  await page.goto("/");
});
async function create(page, comparison = true) {
  if (comparison) {
    await openOptions(page);
    await page.getByRole("button", { name: "Compare options", exact: true }).click();
    await page.getByLabel("Option 1", { exact: true }).fill("Keep current tool");
    await page.getByLabel("Option 2", { exact: true }).fill("Build in-house");
    await page.getByLabel("Criterion 1", { exact: true }).fill("Affordability");
    await page.getByLabel("Criterion 2", { exact: true }).fill("Flexibility");
  }
  await page.getByLabel("Ask the council a question", { exact: true }).fill("Which approach should we use for a reversible pilot?");
  await page.getByRole("button", { name: "Send question to council" }).click();
  const c = page.getByRole("region", { name: /^Decision commitments(?:, .+)?$/ }).first();
  await c.getByRole("button", { name: "Commit to a decision", exact: true }).click();
  const choice = c.getByLabel("What have you decided?", { exact: true });
  if (comparison) await choice.selectOption("Keep current tool"); else await choice.fill("Run a reversible pilot");
  await c.getByLabel("Why this choice, despite the trade-offs?", { exact: true }).fill("Protect cash while measuring the constraints.");
  await c.getByLabel("Who owns the next action?", { exact: true }).fill("Sam");
  await c.getByLabel("What is the next concrete action?", { exact: true }).fill("Run the workflow with five users for one week.");
  await c.getByLabel("What observable condition would make you reconsider?", { exact: true }).fill("Two users cannot finish without help.");
  await c.getByLabel("First review date (UTC)", { exact: true }).fill("2000-01-01");
  return c;
}
async function save(c) {
  await c.getByRole("button", { name: "Save decision commitment", exact: true }).click();
  await expect(c.getByText("YOUR DECISION · OPEN", { exact: true })).toBeVisible();
}
async function review(c, disposition, observations, date = "2099-01-01") {
  await c.getByLabel("Observations and reasons for your next step", { exact: true }).fill(observations);
  await c.getByLabel("Your next step", { exact: true }).selectOption(disposition);
  if (disposition !== "close") await c.getByLabel("Next review date (UTC)", { exact: true }).fill(date);
  await c.getByRole("button", { name: "Save decision review", exact: true }).click();
  await expect(c.getByText(observations, { exact: true })).toBeVisible();
}
test("decision to due queue, review, provenance, export, reassessment and responsive journey", async ({ page }) => {
  const errors = [], failures = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", r => { if (r.status() >= 400) failures.push(r.url()); });
  const c = await create(page);
  await page.reload();
  await c.getByRole("button", { name: "Commit to a decision", exact: true }).click();
  await expect(c.getByLabel("Who owns the next action?", { exact: true })).toHaveValue("Sam");
  await save(c);
  const queue = page.getByRole("region", { name: /^Decision review queue(?:, .+)?$/ });
  await openOptions(page);
  await queue.getByRole("button", { name: /Decision review queue/ }).click();
  await expect(queue.getByText("Review due · 2000-01-01", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /New conversation/ }).click();
  await queue.getByRole("button", { name: /Open decision in/ }).first().click();
  await expect(c.locator(".commitment-record")).toBeFocused();
  await review(c, "reconsider", "Three of five users needed help. The saved tripwire was crossed.");
  await expect(queue.getByText("Needs reconsideration · 2099-01-01", { exact: true })).toBeVisible();
  await c.getByText("Original commitment and exact council record", { exact: true }).click();
  await expect(c.locator("pre")).toContainText('"skeptic"');
  await expect(c.locator("pre")).toContainText('"stage2"');
  const event = page.waitForEvent("download");
  await c.getByRole("button", { name: "Export decision commitment", exact: true }).click();
  const stream = await (await event).createReadStream(); let body = "";
  for await (const chunk of stream) body += chunk;
  const record = JSON.parse(body);
  expect(record.review_on).toBe("2000-01-01"); expect(record.reviews[0].review_on).toBe("2099-01-01");
  expect(record.baseline.answer.metadata.decision.options).toEqual(["Keep current tool", "Build in-house"]);
  expect(record.baseline.answer.stage1.length).toBeGreaterThan(1);
  expect(record.reviews[0].disposition).toBe("reconsider");
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await c.getByText("Original commitment and exact council record", { exact: true }).click();
  await c.locator(".commitment-record").evaluate(el => el.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: "/tmp/council-commitment-desktop.png" });
  await page.getByRole("button", { name: /Switch to dark theme/ }).click();
  await c.getByRole("button", { name: "Export decision commitment", exact: true }).evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  await page.screenshot({ path: "/tmp/council-commitment-dark.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.locator(".sidebar").evaluate(e => e.getBoundingClientRect().right)).toBeLessThanOrEqual(0);
  await c.getByRole("button", { name: "Save decision review", exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-commitment-phone.png" });
  await c.getByRole("button", { name: "Reassess with latest saved review", exact: true }).click();
  await expect(page.getByRole("region", { name: /^Decision revision changes(?:, .+)?$/ })).toBeVisible();
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem("council.selected")));
  const saved = await (await fetch(`${base}/api/conversations/${id}`)).json();
  expect(saved.messages.at(-1).metadata.revision.context.at(-1)).toBe(record.reviews[0].observations);
  expect(saved.commitments[0].baseline).toEqual(record.baseline);
  await page.reload();
  await expect(c.getByText("YOUR DECISION · RECONSIDER", { exact: true })).toBeVisible();
  expect(errors).toEqual([]); expect(failures).toEqual([]);
});

test("failure recovery, stale tabs, offline review, closure and non-comparison answer", async ({ page }) => {
  const c = await create(page, false);
  await page.route("**/commitments", async route => {
    if (route.request().method() === "POST") return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ detail: "Storage temporarily unavailable. Retry saving." }) });
    return route.fallback();
  });
  await c.getByRole("button", { name: "Save decision commitment", exact: true }).click();
  await expect(c.getByRole("alert")).toContainText("Storage temporarily unavailable");
  await expect(c.getByLabel("Who owns the next action?", { exact: true })).toHaveValue("Sam");
  await page.unroute("**/commitments"); await save(c);
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem("council.selected")));
  const record = (await (await fetch(`${base}/api/conversations/${id}`)).json()).commitments[0];
  // Simulate another tab appending a review while this tab keeps its old revision.
  const response = await fetch(`${base}/api/conversations/${id}/commitments/${record.id}/reviews`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expected_revision: 1, observations: "Other tab observations", disposition: "continue", review_on: "2099-01-01" }) });
  expect(response.status).toBe(201);
  await c.getByLabel("Observations and reasons for your next step", { exact: true }).fill("My observations survive the conflict");
  await c.getByLabel("Next review date (UTC)", { exact: true }).fill("2099-02-01");
  await c.getByRole("button", { name: "Save decision review", exact: true }).click();
  await expect(c.getByRole("alert")).toContainText("Another tab saved a review");
  await c.getByRole("button", { name: "Reload saved decisions", exact: true }).click();
  await expect(c.getByText("Other tab observations", { exact: true })).toBeVisible();
  await expect(c.getByRole("alert")).toHaveCount(0);
  await expect(c.getByLabel("Observations and reasons for your next step", { exact: true })).toHaveValue("My observations survive the conflict");
  await configure({ offline: true }); await page.reload();
  await expect(c.getByLabel("Observations and reasons for your next step", { exact: true })).toHaveValue("My observations survive the conflict");
  await c.getByRole("button", { name: "Save decision review", exact: true }).click();
  await expect(c.getByText("My observations survive the conflict", { exact: true })).toBeVisible();
  await review(c, "close", "Pilot finished; no further action is needed.");
  await expect(c.getByText("YOUR DECISION · CLOSED", { exact: true })).toBeVisible();
  const q = page.getByRole("region", { name: /^Decision review queue(?:, .+)?$/ });
  await openOptions(page);
  await q.getByRole("button", { name: /Decision review queue/ }).click();
  await q.getByLabel("Show decisions", { exact: true }).selectOption("closed");
  await expect(q.getByText("Run a reversible pilot", { exact: true })).toBeVisible();
  await c.getByRole("button", { name: "Commit to a decision", exact: true }).click();
  await expect(c.getByRole("button", { name: "Save decision commitment", exact: true })).toBeDisabled();
});

test("queue handles malformed data and refresh failure without breaking research", async ({ page }) => {
  const queue = page.getByRole("region", { name: /^Decision review queue(?:, .+)?$/ });
  await page.route("**/api/commitments", route => route.fulfill({ json: { unexpected: true } }));
  await openOptions(page);
  await queue.getByRole("button", { name: /Decision review queue/ }).click();
  await expect(queue.getByRole("alert")).toContainText("Could not read the decision queue");
  await expect(page.getByLabel("Ask the council a question", { exact: true })).toBeVisible();
  await page.unroute("**/api/commitments");
  await queue.getByRole("button", { name: "Refresh decision queue", exact: true }).click();
  await expect(queue.getByRole("alert")).toHaveCount(0);
  await expect(queue.getByText(/saved decisions\./)).toBeVisible();
  await queue.getByLabel("Show decisions", { exact: true }).selectOption("attention");
  await expect(queue.getByText("Needs reconsideration · 2099-01-01", { exact: true })).toBeVisible();
});
