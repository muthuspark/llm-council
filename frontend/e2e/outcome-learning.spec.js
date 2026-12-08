import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
const base = "http://127.0.0.1:8040";
let server;
const configure = state => fetch(`${base}/qa/state`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state) });
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  server = spawn(`${root}.venv/bin/python`, ["tests/serve_decision_e2e.py", "8040"], { cwd: root, stdio: "pipe" });
  await expect.poll(async () => { try { return (await fetch(`${base}/`)).status; } catch { return 0; } }).toBe(200);
});
test.afterAll(() => server?.kill());
test.beforeEach(async ({ page }) => {
  await configure({ offline: false });
  await page.route("http://localhost:8001/**", route => route.continue({ url: route.request().url().replace("http://localhost:8001", base) }));
  await page.goto("/");
});
const content = {
  "Lesson name": "Measure support burden before scaling",
  "What did you expect to happen?": "Four of five users would finish unaided.",
  "What explains the gap or confirms your expectation?": "Training may be missing; the test cannot isolate the cause.",
  "What should the next council learn?": "Measure unaided completion before expanding a workflow.",
  "When should this lesson apply?": "Untested onboarding workflows with first-time users.",
  "When could this lesson be wrong?": "Experienced users may differ; repeat with a larger sample.",
};
async function reviewedDecision(page, close = true) {
  await page.getByLabel("Ask the council a question", { exact: true }).fill("Should we roll out the new workflow?");
  await page.getByRole("button", { name: "Send question to council" }).click();
  const c = page.getByRole("region", { name: "Decision commitments", exact: true }).first();
  await c.getByRole("button", { name: "Commit to a decision", exact: true }).click();
  for (const [label, text] of Object.entries({ "What have you decided?": "Pilot with five users", "Why this choice, despite the trade-offs?": "Keep the rollout reversible", "Who owns the next action?": "Sam", "What is the next concrete action?": "Run a one-week pilot", "What observable condition would make you reconsider?": "Two users need assistance" })) await c.getByLabel(label, { exact: true }).fill(text);
  await c.getByLabel("First review date (UTC)", { exact: true }).fill("2000-01-01");
  await c.getByRole("button", { name: "Save decision commitment", exact: true }).click();
  await c.getByLabel("Observations and reasons for your next step", { exact: true }).fill("Three of five users needed help with setup.");
  await c.getByLabel("Your next step", { exact: true }).selectOption(close ? "close" : "continue");
  if (!close) await c.getByLabel("Next review date (UTC)", { exact: true }).fill("2099-01-01");
  await c.getByRole("button", { name: "Save decision review", exact: true }).click();
  await c.getByText("Turn this outcome into future council learning", { exact: true }).click();
  return c.locator(".outcome-learning");
}
async function fillLesson(panel) { for (const [label, text] of Object.entries(content)) await panel.getByLabel(label, { exact: true }).fill(text); }

test("review to learning to independent future council, provenance, reload, themes and mobile", async ({ page }) => {
  const errors = [], failures = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", r => { if (r.status() >= 400) failures.push(`${r.status()} ${r.url()}`); });
  let panel = await reviewedDecision(page);
  await expect(panel.getByRole("button", { name: "Save outcome lesson", exact: true })).toBeDisabled();
  await fillLesson(panel);
  await page.reload();
  panel = page.locator(".outcome-learning").first();
  await panel.getByText("Turn this outcome into future council learning", { exact: true }).click();
  await expect(panel.getByLabel("When could this lesson be wrong?", { exact: true })).toHaveValue(content["When could this lesson be wrong?"]);
  await configure({ offline: true });
  await panel.getByRole("button", { name: "Save outcome lesson", exact: true }).click();
  await expect(panel.getByRole("status")).toContainText("Outcome lesson saved");
  const origin = await page.evaluate(() => JSON.parse(localStorage.getItem("council.selected")));
  const lessons = await (await fetch(`${base}/api/memories`)).json();
  expect(lessons).toHaveLength(1);
  const original = lessons[0].provenance.outcome_learning.commitment;
  expect(original.reviews[0].observations).toBe("Three of five users needed help with setup.");
  expect(original.baseline.answer.stage1.length).toBeGreaterThan(1);
  expect(original.baseline.answer.stage2.length).toBeGreaterThan(0);
  await page.reload();
  panel = page.locator(".outcome-learning").first();
  await panel.getByText("Turn this outcome into future council learning", { exact: true }).click();
  await expect(panel.getByRole("status")).toContainText("Outcome lesson saved");
  await expect(panel.getByRole("button", { name: "Save outcome lesson", exact: true })).toHaveCount(0);
  await panel.getByText(content["Lesson name"], { exact: true }).click();
  await panel.getByText("Outcome-backed lesson · user-reported experience", { exact: true }).click();
  await expect(panel.getByText(content["When could this lesson be wrong?"], { exact: true })).toBeVisible();
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await panel.getByText("Outcome-backed lesson · user-reported experience", { exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-outcome-desktop.png" });
  await page.getByRole("button", { name: /Switch to dark theme/ }).click();
  await page.screenshot({ path: "/tmp/council-outcome-dark.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.locator(".sidebar").evaluate(e => e.getBoundingClientRect().right)).toBeLessThanOrEqual(0);
  await panel.getByText("Outcome-backed lesson · user-reported experience", { exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-outcome-phone.png" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await configure({ offline: false });
  await page.reload();
  await page.getByRole("button", { name: /New conversation/ }).click();
  const library = page.locator(".council-memory");
  await library.locator("summary").first().click();
  await library.getByRole("button", { name: `Use lesson: ${content["Lesson name"]}`, exact: true }).click();
  await page.getByLabel("Ask the council a question", { exact: true }).fill("Should we launch a different onboarding workflow?");
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(page.getByRole("region", { name: "Decision commitments", exact: true })).toBeVisible();
  const prompts = await (await fetch(`${base}/qa/prompts`)).json();
  const learned = prompts.filter(p => JSON.stringify(p.messages).includes('reported_experience'));
  expect(learned.length).toBeGreaterThanOrEqual(7);
  for (const p of learned) {
    const text = JSON.stringify(p.messages);
    expect(text).toContain("Three of five users needed help with setup.");
    expect(text).toContain("Experienced users may differ");
    expect(text).toContain("recorded retrospectively");
  }
  const current = await page.evaluate(() => JSON.parse(localStorage.getItem("council.selected")));
  expect(current).not.toBe(origin);
  const saved = await (await fetch(`${base}/api/conversations/${current}`)).json();
  expect(saved.messages.at(-1).metadata.memories).toEqual(lessons);
  expect(errors).toEqual([]); expect(failures).toEqual([]);
});

test("save failure, draft recovery, malformed library and lost response retry", async ({ page }) => {
  const panel = await reviewedDecision(page);
  await fillLesson(panel);
  await page.route("**/lessons", route => route.request().method() === "POST" ? route.fulfill({ status: 503, json: { detail: "Disk temporarily unavailable. Retry saving." } }) : route.fallback());
  await panel.getByRole("button", { name: "Save outcome lesson", exact: true }).click();
  await expect(panel.getByRole("alert")).toContainText("Disk temporarily unavailable");
  await expect(panel.getByLabel("What did you expect to happen?", { exact: true })).toHaveValue(content["What did you expect to happen?"]);
  await page.unroute("**/lessons");
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem("council.selected")));
  const record = (await (await fetch(`${base}/api/conversations/${id}`)).json()).commitments[0];
  await page.route("**/lessons", async route => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fetch({ url: route.request().url().replace("http://localhost:8001", base) });
    await route.fulfill({ status: 502, json: { detail: "Response lost. Retry saving." } });
  });
  await panel.getByRole("button", { name: "Save outcome lesson", exact: true }).click();
  await expect(panel.getByRole("alert")).toContainText("Response lost");
  await page.unroute("**/lessons");
  await panel.getByRole("button", { name: "Save outcome lesson", exact: true }).click();
  await expect(panel.getByRole("status")).toContainText("Outcome lesson saved");
  const response = await fetch(`${base}/api/conversations/${id}/commitments/${record.id}/lessons`);
  expect(await response.json()).toHaveLength(1);
  await page.route("**/lessons", route => route.fulfill({ json: { unexpected: true } }));
  await panel.getByRole("button", { name: "Reload outcome lessons", exact: true }).click();
  await expect(panel.getByRole("alert")).toContainText("Could not read saved outcome lessons");
  await page.unroute("**/lessons");
  await panel.getByRole("button", { name: "Reload outcome lessons", exact: true }).click();
  await expect(panel.getByRole("alert")).toHaveCount(0);
});

test("two-tab review conflict preserves draft and learning stays scoped to the chosen review", async ({ page }) => {
  const panel = await reviewedDecision(page, false);
  await fillLesson(panel);
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem("council.selected")));
  const record = (await (await fetch(`${base}/api/conversations/${id}`)).json()).commitments[0];
  const path = `${base}/api/conversations/${id}/commitments/${record.id}`;
  const appended = await fetch(`${path}/reviews`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expected_revision: record.revision, observations: "After training all five users finished unaided.", disposition: "close" }) });
  expect(appended.status).toBe(201);
  await panel.getByRole("button", { name: "Save outcome lesson", exact: true }).click();
  await expect(panel.getByRole("alert")).toContainText("Another tab saved a review");
  const c = page.getByRole("region", { name: "Decision commitments", exact: true }).first();
  await c.getByRole("button", { name: "Reload saved decisions", exact: true }).click();
  await expect(panel.getByRole("alert")).toHaveCount(0);
  await expect(panel.getByLabel("What did you expect to happen?", { exact: true })).toHaveValue(content["What did you expect to happen?"]);
  await panel.getByLabel("Learn from saved review", { exact: true }).selectOption("1");
  await expect(panel.getByLabel("Lesson name", { exact: true })).toHaveValue("");
  await expect(panel.getByText("After training all five users finished unaided.", { exact: true })).toBeVisible();
  await panel.getByLabel("Learn from saved review", { exact: true }).selectOption("0");
  await expect(panel.getByLabel("Lesson name", { exact: true })).toHaveValue(content["Lesson name"]);
  await panel.getByRole("button", { name: "Save outcome lesson", exact: true }).click();
  await expect(panel.getByRole("status")).toContainText("Outcome lesson saved");
  const lesson = (await (await fetch(`${path}/lessons`)).json())[0];
  expect(lesson.provenance.outcome_learning.commitment.reviews).toHaveLength(1);
  expect(JSON.stringify(lesson)).not.toContain("After training all five");
});
