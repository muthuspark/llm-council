import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
const base = "http://127.0.0.1:8037";
let server;
const configure = state => fetch(`${base}/qa/state`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state) });
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  server = spawn(`${root}.venv/bin/python`, ["tests/serve_decision_e2e.py", "8037"], { cwd: root, stdio: "pipe" });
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
async function exportPlan(planner, page) {
  const pending = page.waitForEvent("download");
  await planner.getByRole("button", { name: "Export test plan", exact: true }).click();
  const stream = await (await pending).createReadStream(); let body = "";
  for await (const chunk of stream) body += chunk;
  return JSON.parse(body);
}
test("council to experiment, branch actions, independent priors, offline reload and provenance export", async ({ page }) => {
  const errors = [], failures = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", r => { if (r.status() >= 400) failures.push(`${r.status()} ${r.url()}`); });
  const { panel, lab } = await create(page); await fill(lab);
  const planner = await plan(lab);
  await expect(planner.getByRole("status")).toContainText("Positive modeled net value: 15");
  const actions = planner.getByRole("region", { name: "Test result actions: Your locked prediction", exact: true });
  await expect(actions.getByRole("row").nth(1)).toContainText("85.714286%Reserve");
  await expect(actions.getByRole("row").nth(2)).toContainText("27.272727%Wait");
  await panel.getByRole("button", { name: "Ask experts for forecasts", exact: true }).click();
  await expect(panel.getByText(/4\/4 estimates available/)).toBeVisible();
  await lab.getByRole("button", { name: "Turn this forecast into a decision", exact: true }).click();
  await planner.getByRole("button", { name: "Is a test worth running?", exact: true }).click();
  await expect(planner.getByRole("region", { name: "Test value by prediction", exact: true })).toContainText("Analyst");
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem("council.selected")));
  const before = await (await fetch(`${base}/api/conversations/${id}`)).json();
  await configure({ offline: true }); await page.reload();
  await lab.getByRole("button", { name: "Turn this forecast into a decision", exact: true }).click();
  await planner.getByRole("button", { name: "Is a test worth running?", exact: true }).click();
  await expect(planner.getByLabel("Test name", { exact: true })).toHaveValue("Demand survey");
  const exported = await exportPlan(planner, page);
  expect(exported.result.rows[0].net).toBeCloseTo(15);
  expect(exported.result.rows).toHaveLength(6); expect(exported.forecast).toEqual(before.forecasts[0]);
  expect(exported.payoff_draft.options[0].name).toBe("Reserve");
  expect(await (await fetch(`${base}/api/conversations/${id}`)).json()).toEqual(before);
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await planner.getByRole("heading", { name: "Price the evidence before collecting it" }).scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await planner.getByRole("status").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-experiment-desktop.png", animations: "disabled" });
  await page.getByRole("button", { name: /Switch to dark theme/ }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await planner.getByRole("status").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-experiment-phone.png", animations: "disabled" });
  expect(errors).toEqual([]); expect(failures).toEqual([]);
});
test("invalid inputs, uninformative tests, impossible signals and live payoff changes", async ({ page }) => {
  const { lab } = await create(page); await fill(lab); const planner = await plan(lab);
  await planner.getByLabel("Total test cost", { exact: true }).fill("");
  await expect(planner.getByRole("status")).toContainText("nonnegative total test cost");
  await expect(planner.getByRole("button", { name: "Export test plan" })).toHaveCount(0);
  await planner.getByLabel("Total test cost", { exact: true }).fill("25");
  await expect(planner.getByRole("status")).toContainText("Test cost exceeds modeled benefit: -5");
  await planner.getByLabel("Positive result when event happens (%)", { exact: true }).fill("101");
  await expect(planner.getByRole("status")).toContainText("between 0 and 100");
  await planner.getByLabel("Positive result when event happens (%)", { exact: true }).fill("0");
  await planner.getByLabel("Positive result when event does not happen (%)", { exact: true }).fill("0");
  await expect(planner.getByText("Impossible under these assumptions", { exact: true })).toBeVisible();
  await expect(planner.getByRole("status")).toContainText("-25");
  await planner.getByLabel("Positive result when event happens (%)", { exact: true }).fill("100");
  await planner.getByLabel("Total test cost", { exact: true }).fill("0");
  await expect(planner.getByRole("status")).toContainText("Positive modeled net value: 40");
  await lab.getByLabel("Option 1 payoff if not", { exact: true }).fill("0");
  await expect(planner.getByRole("status")).toContainText("Test breaks even");
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find(k => k.startsWith("council.experiment-value."));
    localStorage.setItem(key, '{"name":null}');
  });
  await page.reload();
  await lab.getByRole("button", { name: "Turn this forecast into a decision", exact: true }).click();
  await planner.getByRole("button", { name: "Is a test worth running?", exact: true }).click();
  await expect(planner.getByLabel("Test name", { exact: true })).toHaveValue("");
  await expect(planner.getByRole("status")).toContainText("Name the test");
});
test("storage failure retains plan in tab and allows complete export; partial experts stay excluded", async ({ page }) => {
  const { panel, lab } = await create(page);
  await configure({ forecast_mode: "partial" });
  await panel.getByRole("button", { name: "Ask experts for forecasts", exact: true }).click();
  await expect(panel.getByText(/estimates available/).first()).toBeVisible();
  await lab.getByRole("button", { name: "Turn this forecast into a decision", exact: true }).click();
  await fill(lab);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(k, v) {
      if (k.startsWith("council.experiment-value.")) throw new DOMException("Quota exceeded", "QuotaExceededError");
      return original.call(this, k, v);
    };
  });
  const planner = await plan(lab);
  await expect(planner.getByRole("alert")).toContainText("could not save your test plan");
  const exported = await exportPlan(planner, page);
  expect(exported.result.rows.length).toBe(exported.stakes.coverage + 2);
  expect(exported.stakes.coverage).toBeLessThan(exported.stakes.total);
  expect(exported.result.rows[0].net).toBeCloseTo(15);
  await lab.getByLabel("Option 1 payoff if not", { exact: true }).fill("");
  await expect(planner.getByRole("status")).toContainText("Complete the payoff comparison first");
  await expect(planner.getByRole("button", { name: "Export test plan" })).toHaveCount(0);
  await lab.getByLabel("Option 1 payoff if not", { exact: true }).fill("-100");
  await expect(planner.getByLabel("Test name", { exact: true })).toHaveValue("Demand survey");
  await expect(planner.getByRole("status")).toContainText("Positive modeled net value: 15");
});
test("historical planning retains priors and another forecast receives an independent test draft", async ({ page }) => {
  const { panel, lab } = await create(page); await fill(lab); const planner = await plan(lab);
  await configure({ forecast_today: "2099-01-01" });
  await page.clock.install({ time: new Date("2099-01-01T12:00:00Z") }); await page.reload();
  await panel.getByLabel("Observed outcome", { exact: true }).selectOption("no");
  await panel.getByLabel("What happened, and what supports this outcome?", { exact: true }).fill("Annual orders showed no demand growth.");
  await panel.getByRole("button", { name: "Save final resolution", exact: true }).click();
  await lab.getByRole("button", { name: "Turn this forecast into a decision", exact: true }).click();
  await planner.getByRole("button", { name: "Is a test worth running?", exact: true }).click();
  await expect(planner.getByText(/Historical exploration only/)).toBeVisible();
  await expect(planner.getByRole("status")).toContainText("Positive modeled net value: 15");
  const exported = await exportPlan(planner, page);
  expect(exported.forecast.resolution.outcome).toBe("no"); expect(exported.result.rows[0].probability).toBe(60);
  await panel.getByRole("button", { name: "Lock a prediction", exact: true }).click();
  await panel.getByLabel("What future event are you predicting?", { exact: true }).fill("Demand grows next year");
  await panel.getByLabel("Exactly what would count as happened?", { exact: true }).fill("Next year's annual orders grow by twenty percent.");
  await panel.getByLabel("Resolution deadline (UTC)", { exact: true }).fill("2099-12-31");
  await panel.getByRole("button", { name: "Save locked forecast", exact: true }).click();
  const second = panel.getByRole("region", { name: "Forecast Decision Lab", exact: true }).last();
  await second.getByRole("button", { name: "Turn this forecast into a decision", exact: true }).click();
  await fill(second);
  const secondPlan = second.getByRole("region", { name: "Experiment planner", exact: true });
  await secondPlan.getByRole("button", { name: "Is a test worth running?", exact: true }).click();
  await expect(secondPlan.getByLabel("Test name", { exact: true })).toHaveValue("");
  await expect(planner.first().getByLabel("Test name", { exact: true })).toHaveValue("Demand survey");
});
