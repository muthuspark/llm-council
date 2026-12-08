import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
const base = "http://127.0.0.1:8038";
let server;
const configure = state => fetch(`${base}/qa/state`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state) });
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  server = spawn(`${root}.venv/bin/python`, ["tests/serve_decision_e2e.py", "8038"], { cwd: root, stdio: "pipe" });
  await expect.poll(async () => { try { return (await fetch(`${base}/`)).status; } catch { return 0; } }).toBe(200);
});
test.afterAll(() => server?.kill());
test.beforeEach(async ({ page }) => {
  await configure({ mode: "normal", offline: false, slow: false, forecast_today: null, forecast_mode: "normal" });
  await page.route("http://localhost:8001/**", route => route.continue({ url: route.request().url().replace("http://localhost:8001", base) }));
  await page.goto("/");
});
async function create(page) {
  await page.getByLabel("Ask the council a question", { exact: true }).fill("Should we reserve capacity if demand grows?");
  await page.getByRole("button", { name: "Send question to council", exact: true }).click();
  const panel = page.getByRole("region", { name: "Prospective forecasts", exact: true }).first();
  await panel.getByRole("button", { name: "Lock a prediction", exact: true }).click();
  await panel.getByLabel("What future event are you predicting?", { exact: true }).fill("Demand grows by twenty percent");
  await panel.getByLabel("Exactly what would count as happened?", { exact: true }).fill("Annual demand exceeds last year by twenty percent in our orders log.");
  await panel.getByLabel("Resolution deadline (UTC)", { exact: true }).fill("2099-01-01");
  await panel.getByLabel("Your probability (%)", { exact: true }).fill("60");
  await panel.getByRole("button", { name: "Save locked forecast", exact: true }).click();
  const lab = panel.getByRole("region", { name: "Forecast Decision Lab", exact: true });
  await lab.getByRole("button", { name: "Turn this forecast into a decision", exact: true }).click();
  return { panel, lab };
}
async function fill(lab) {
  await lab.getByLabel("Common payoff unit", { exact: true }).fill("net dollars over one year");
  for (const [i, name, yes, no] of [[1, "Reserve", "100", "-100"], [2, "Wait", "0", "0"]]) {
    await lab.getByLabel(`Option ${i} name`, { exact: true }).fill(name);
    await lab.getByLabel(`Option ${i} payoff if happens`, { exact: true }).fill(yes);
    await lab.getByLabel(`Option ${i} payoff if not`, { exact: true }).fill(no);
  }
}
async function plan(lab) {
  await lab.getByRole("button", { name: "Is a test worth running?", exact: true }).click();
  const planner = lab.getByRole("region", { name: "Experiment planner", exact: true });
  await planner.getByLabel("Test name", { exact: true }).fill("Demand survey");
  await planner.getByLabel("What counts as a positive test result?", { exact: true }).fill("At least 40% of respondents intend to order.");
  await planner.getByLabel("Positive result when event happens (%)", { exact: true }).fill("80");
  await planner.getByLabel("Positive result when event does not happen (%)", { exact: true }).fill("20");
  await planner.getByLabel("Total test cost", { exact: true }).fill("5");
  return planner;
}
async function prepare(page, { experts = true, partial = false, impossible = false } = {}) {
  const { panel, lab } = await create(page);
  if (experts) {
    if (partial) await configure({ forecast_mode: "partial" });
    await panel.getByRole("button", { name: "Ask experts for forecasts", exact: true }).click();
    await expect(panel.getByText(/estimates available/).first()).toBeVisible();
    await lab.getByRole("button", { name: "Turn this forecast into a decision", exact: true }).click();
  }
  await fill(lab); const planner = await plan(lab);
  if (impossible) {
    await planner.getByLabel("Positive result when event happens (%)", { exact: true }).fill("0");
    await planner.getByLabel("Positive result when event does not happen (%)", { exact: true }).fill("0");
  }
  await planner.getByRole("button", { name: "Run this test and track the decision", exact: true }).click();
  const lock = planner.getByRole("region", { name: "Lock evidence plan", exact: true });
  const record = panel.getByRole("region", { name: "Evidence-to-Decision", exact: true });
  return { panel, lab, planner, lock, record };
}
async function lockPlan(lock) {
  await lock.getByLabel("What supports these accuracy estimates?", { exact: true }).fill("Hypothetical rates for planning; validate against last year's survey.");
  await lock.getByRole("checkbox").check();
  await lock.getByRole("button", { name: "Lock test assumptions", exact: true }).click();
}
async function observe(record, outcome = "negative") {
  await record.getByLabel("Observed test result", { exact: true }).selectOption(outcome);
  await record.getByLabel("Observations and supporting record", { exact: true }).fill("10 of 100 intend to order; survey.csv collected today.");
  await record.getByRole("button", { name: "Save result and update decision", exact: true }).click();
}
async function saved(page) {
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem("council.selected")));
  return (await fetch(`${base}/api/conversations/${id}`)).json();
}
test("complete council to frozen test to changed action, offline reload, export and original scoring", async ({ page }) => {
  const errors = [], failures = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", r => { if (r.status() >= 400) failures.push(`${r.status()} ${r.url()}`); });
  const { panel, lab, lock, record } = await prepare(page);
  const before = await saved(page);
  await expect(lock.getByRole("button", { name: "Lock test assumptions" })).toBeDisabled();
  await lockPlan(lock);
  await expect(record).toContainText("4/4 expert estimates frozen");
  await lab.getByLabel("Option 1 name", { exact: true }).fill("Edited sandbox");
  await expect(record).not.toContainText("Edited sandbox");
  await record.getByLabel("Observed test result", { exact: true }).selectOption("negative");
  await record.getByLabel("Observations and supporting record", { exact: true }).fill("10 of 100 intend to order; survey.csv collected today.");
  await page.reload();
  await expect(record.getByLabel("Observed test result", { exact: true })).toHaveValue("negative");
  await configure({ offline: true });
  await record.getByRole("button", { name: "Save result and update decision", exact: true }).click();
  await expect(record.getByRole("status")).toContainText("Best action changes: Reserve → Wait");
  const table = record.getByRole("region", { name: "Observed evidence decision changes", exact: true });
  await expect(table.getByRole("row").nth(1)).toContainText("27.272727%");
  await expect(table).toContainText("Analyst");
  const pending = page.waitForEvent("download");
  await record.getByRole("button", { name: "Export evidence update", exact: true }).click();
  const stream = await (await pending).createReadStream(); let body = "";
  for await (const chunk of stream) body += chunk;
  const exported = JSON.parse(body);
  expect(exported.evidence_update.analysis.rows[0].posterior).toBeCloseTo(27.272727);
  expect(exported.evidence_update.baseline.round).toEqual(before.forecasts[0].round);
  expect(exported.evidence_update.plan.options[0].name).toBe("Reserve");
  const after = await saved(page); expect(after.messages).toEqual(before.messages);
  const original = { ...after.forecasts[0] }; delete original.evidence_update;
  expect(original).toEqual(before.forecasts[0]);
  await page.reload();
  await expect(record.getByRole("status")).toContainText("Reserve → Wait");
  await expect(record.getByRole("button", { name: "Save result and update decision" })).toHaveCount(0);
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 }); await record.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await record.getByRole("heading", { name: "Does this evidence change the action?" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-evidence-update-desktop.png", animations: "disabled" });
  await page.getByRole("button", { name: /Switch to dark theme/ }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await record.getByRole("heading", { name: "Does this evidence change the action?" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-evidence-update-phone.png", animations: "disabled" });
  await configure({ forecast_today: "2099-01-01" });
  await page.clock.install({ time: new Date("2099-01-01T12:00:00Z") }); await page.reload();
  await panel.getByLabel("Observed outcome", { exact: true }).selectOption("yes");
  await panel.getByLabel("What happened, and what supports this outcome?", { exact: true }).fill("Annual orders grew 25% in ledger.");
  await panel.getByRole("button", { name: "Save final resolution", exact: true }).click();
  await expect(panel.getByText("Your Brier error: 0.160 · Pool: 0.250", { exact: true })).toBeVisible();
  await expect(record.getByRole("status")).toContainText("27.272727%");
  expect(errors).toEqual([]); expect(failures).toEqual([]);
});
test("save failures and malformed responses retain drafts; stale updates conflict and reload recovers", async ({ page }) => {
  const { lock, record, panel } = await prepare(page, { experts: false });
  await expect(lock).toContainText("Only your personal prior will be frozen");
  let failed = true;
  await page.route("**/evidence-plan", route => failed ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ detail: "Disk unavailable" }) }) : route.fallback());
  await lockPlan(lock); await expect(lock.getByRole("alert")).toContainText("Disk unavailable");
  await expect(lock.getByLabel("What supports these accuracy estimates?", { exact: true })).toHaveValue(/Hypothetical/);
  failed = false;
  await lock.getByRole("button", { name: "Lock test assumptions", exact: true }).click();
  await expect(record).toBeVisible();
  await page.route("**/evidence-observation", async route => {
    const response = await route.fetch({ url: route.request().url().replace("http://localhost:8001", base) });
    const persisted = await response.json();
    await route.fulfill({ response, body: JSON.stringify({ id: persisted.id, evidence_update: { plan: {}, baseline: { priors: [] } } }) });
  });
  await observe(record);
  await expect(record.getByRole("alert")).toContainText("Could not read the saved evidence record");
  await expect(record.getByLabel("Observations and supporting record", { exact: true })).toHaveValue(/10 of 100/);
  await page.unroute("**/evidence-observation");
  await record.getByLabel("Observed test result", { exact: true }).selectOption("positive");
  await record.getByRole("button", { name: "Save result and update decision", exact: true }).click();
  await expect(record.getByRole("alert")).toContainText("already saved");
  await expect(record.getByLabel("Observed test result", { exact: true })).toHaveValue("positive");
  await panel.getByRole("button", { name: "Reload forecasts", exact: true }).click();
  await expect(record).toContainText("Reported result: negative");
  await expect(record.getByRole("status")).toContainText("Reserve → Wait");
});
test("impossible signals exclude missing experts and do not invent posteriors", async ({ page }) => {
  const { lock, record } = await prepare(page, { partial: true, impossible: true });
  await lockPlan(lock); await observe(record, "positive");
  await expect(record.getByRole("region", { name: "Observed evidence decision changes", exact: true })).toContainText("Impossible under frozen assumptions");
  await expect(record.getByRole("status")).toContainText("no posterior can be calculated");
  const data = await saved(page);
  expect(data.forecasts[0].evidence_update.baseline.coverage).toBe(3);
  expect(data.forecasts[0].evidence_update.analysis.rows).toHaveLength(5);
});
test("inconclusive evidence remains unupdated", async ({ page }) => {
  const { lock, record } = await prepare(page, { experts: false });
  await lockPlan(lock); await observe(record, "inconclusive");
  await expect(record.getByRole("status")).toContainText("no probability update");
  await expect(record.getByRole("region", { name: "Observed evidence decision changes", exact: true })).toContainText("Not updated");
});
test("late evidence is rejected without losing report; resolved plans remain inspectable", async ({ page }) => {
  const { lock, record, panel } = await prepare(page, { experts: false }); await lockPlan(lock);
  await configure({ forecast_today: "2099-01-01" }); await observe(record);
  await expect(record.getByRole("alert")).toContainText("Late evidence cannot become a prospective update");
  await expect(record.getByLabel("Observations and supporting record", { exact: true })).toHaveValue(/10 of 100/);
  await page.clock.install({ time: new Date("2099-01-01T12:00:00Z") }); await page.reload();
  await expect(record.getByRole("status")).toContainText("closed prospective observation entry");
  await panel.getByLabel("Observed outcome", { exact: true }).selectOption("void");
  await panel.getByLabel("What happened, and what supports this outcome?", { exact: true }).fill("Missing annual orders log.");
  await panel.getByRole("button", { name: "Save final resolution", exact: true }).click();
  await expect(record).toContainText("Demand survey: from evidence to action");
  expect((await saved(page)).forecasts[0].evidence_update.observation).toBeNull();
});
test("expert collection after locking cannot add hindsight priors; keyboard save and storage failure recovery", async ({ page }) => {
  const { panel, lock, record } = await prepare(page, { experts: false });
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith("council.evidence-")) throw new DOMException("Quota exceeded", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await lock.getByLabel("What supports these accuracy estimates?", { exact: true }).fill("Assumed from a past validation sample.");
  await expect(lock.getByRole("alert")).toContainText("could not retain your draft");
  await lock.getByRole("checkbox").check();
  await lock.getByRole("button", { name: "Lock test assumptions", exact: true }).focus();
  await page.keyboard.press("Enter"); await expect(record).toBeVisible();
  await panel.getByRole("button", { name: "Ask experts for forecasts", exact: true }).click();
  await expect(panel.getByText(/4\/4 estimates available/)).toBeVisible();
  await expect(record).toContainText("0/0 expert estimates frozen");
  await observe(record, "positive");
  await expect(record.getByRole("status")).toContainText("Best action unchanged: Reserve → Reserve");
  expect((await saved(page)).forecasts[0].evidence_update.analysis.rows).toHaveLength(1);
});
