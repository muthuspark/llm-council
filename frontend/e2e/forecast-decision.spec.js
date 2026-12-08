import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
const base = "http://127.0.0.1:8036";
let server;
const configure = state => fetch(`${base}/qa/state`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state) });
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  server = spawn(`${root}.venv/bin/python`, ["tests/serve_decision_e2e.py", "8036"], { cwd: root, stdio: "pipe" });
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
async function download(lab, page) {
  const pending = page.waitForEvent("download");
  await lab.getByRole("button", { name: "Export decision analysis", exact: true }).click();
  const stream = await (await pending).createReadStream(); let body = "";
  for await (const chunk of stream) body += chunk;
  return JSON.parse(body);
}

test("full council journey to decision, expert disagreement, switching threshold, information value and offline export", async ({ page }) => {
  const errors = [], failures = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", r => { if (r.status() >= 400) failures.push(`${r.status()} ${r.url()}`); });
  const { panel, lab } = await create(page);
  await expect(lab.getByRole("button", { name: "Export decision analysis" })).toHaveCount(0);
  await fill(lab);
  await expect(lab.getByText(/Your prediction favors: Reserve/)).toBeVisible();
  await expect(lab.getByText(/No expert pool available/)).toBeVisible();
  await panel.getByRole("button", { name: "Ask experts for forecasts", exact: true }).click();
  await expect(panel.getByText(/4\/4 estimates available/)).toBeVisible();
  // Collection remounts the saved forecast; payoff drafts remain scoped to its ID.
  await lab.getByRole("button", { name: "Turn this forecast into a decision", exact: true }).click();
  await expect(lab.getByLabel("Option 1 name", { exact: true })).toHaveValue("Reserve");
  await expect(lab.getByText(/Expert disagreement changes the preferred choice/)).toBeVisible();
  await expect(lab.getByRole("region", { name: "Expected payoff comparison", exact: true })).toContainText("Analyst");
  await expect(lab.getByText("At 50%: Reserve / Wait tie for best.", { exact: true })).toBeVisible();
  await lab.getByText("How much could better information be worth?", { exact: true }).click();
  await expect(lab.getByText(/perfect advance knowledge has value at most/)).toContainText("40 net dollars over one year");
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem("council.selected")));
  const before = await (await fetch(`${base}/api/conversations/${id}`)).json();
  await configure({ offline: true });
  await page.reload();
  await lab.getByRole("button", { name: "Turn this forecast into a decision", exact: true }).click();
  await expect(lab.getByLabel("Option 1 payoff if not", { exact: true })).toHaveValue("-100");
  const exported = await download(lab, page);
  expect(exported.result.personal.best).toBeCloseTo(20); expect(exported.result.personal.information_value).toBeCloseTo(40);
  expect(exported.forecast).toEqual(before.forecasts[0]); expect(exported.result.coverage).toBe(4);
  expect(await (await fetch(`${base}/api/conversations/${id}`)).json()).toEqual(before);
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await lab.getByRole("heading", { name: "Choices implied by the predictions", exact: true }).scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await lab.getByRole("heading", { name: "Choices implied by the predictions", exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-stakes-desktop.png", animations: "disabled" });
  await page.getByRole("button", { name: /Switch to dark theme/ }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await lab.getByRole("heading", { name: "Choices implied by the predictions", exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-stakes-phone.png", animations: "disabled" });
  expect(errors).toEqual([]); expect(failures).toEqual([]);
});

test("invalid inputs, live edits, option limits and damaged draft recovery", async ({ page }) => {
  const { lab } = await create(page); await fill(lab);
  await lab.getByLabel("Option 2 name", { exact: true }).fill(" reserve ");
  await expect(lab.getByRole("status")).toContainText("distinct option names");
  await expect(lab.getByRole("button", { name: "Export decision analysis" })).toHaveCount(0);
  await lab.getByLabel("Option 2 name", { exact: true }).fill("Wait");
  await lab.getByLabel("Option 1 payoff if not", { exact: true }).fill("");
  await expect(lab.getByRole("status")).toContainText("Enter both net payoffs");
  await lab.getByLabel("Option 1 payoff if not", { exact: true }).fill("-200");
  await expect(lab.getByText(/Your prediction favors: Wait/)).toBeVisible();
  for (let i = 0; i < 4; i++) await lab.getByRole("button", { name: "Add payoff option", exact: true }).click();
  await expect(lab.getByRole("button", { name: "Add payoff option", exact: true })).toBeDisabled();
  for (let i = 6; i > 2; i--) await lab.getByRole("button", { name: `Remove option ${i}`, exact: true }).click();
  await expect(lab.getByRole("button", { name: "Remove option 1", exact: true })).toBeDisabled();
  await expect(lab.getByRole("button", { name: "Export decision analysis" })).toBeVisible();
  await lab.getByLabel("Option 1 payoff if happens", { exact: true }).fill("0.0000001");
  await lab.getByLabel("Option 1 payoff if not", { exact: true }).fill("0.0000001");
  await expect(lab.getByText(/Expected payoff: 0.0000001 net dollars/)).toBeVisible();
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find(k => k.startsWith("council.forecast-stakes."));
    localStorage.setItem(key, '{"unit": "x", "options": [null, null]}');
  });
  await page.reload();
  await lab.getByRole("button", { name: "Turn this forecast into a decision", exact: true }).click();
  await expect(lab.getByLabel("Common payoff unit", { exact: true })).toHaveValue("");
  await expect(lab.getByRole("status")).toContainText("Name one common unit");
});

test("unavailable storage reports draft failure; exports still work and partial experts stay excluded", async ({ page }) => {
  const { panel, lab } = await create(page);
  await configure({ forecast_mode: "partial" });
  await panel.getByRole("button", { name: "Ask experts for forecasts", exact: true }).click();
  await expect(panel.getByText(/estimates available/).first()).toBeVisible();
  await lab.getByRole("button", { name: "Turn this forecast into a decision", exact: true }).click();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(k, v) {
      if (k.startsWith("council.forecast-stakes.")) throw new DOMException("Quota exceeded", "QuotaExceededError");
      return original.call(this, k, v);
    };
  });
  await fill(lab);
  await expect(lab.getByRole("alert")).toContainText("could not save your draft");
  const exported = await download(lab, page);
  expect(exported.result.coverage).toBeLessThan(exported.result.total);
  expect(exported.result.excluded.length).toBeGreaterThan(0);
  expect(exported.result.personal.information_value).toBeCloseTo(40);
});

test("resolved exploration retains original probabilities and payoff drafts stay isolated between forecasts", async ({ page }) => {
  const { panel, lab } = await create(page); await fill(lab);
  await configure({ forecast_today: "2099-01-01" });
  await page.clock.install({ time: new Date("2099-01-01T12:00:00Z") });
  await page.reload();
  await panel.getByLabel("Observed outcome", { exact: true }).selectOption("no");
  await panel.getByLabel("What happened, and what supports this outcome?", { exact: true }).fill("Demand was flat according to the annual orders log.");
  await panel.getByRole("button", { name: "Save final resolution", exact: true }).click();
  await lab.getByRole("button", { name: "Turn this forecast into a decision", exact: true }).click();
  await expect(lab.getByText(/Historical exploration/)).toBeVisible();
  await expect(lab.getByText(/Your prediction favors: Reserve/)).toBeVisible();
  const exported = await download(lab, page);
  expect(exported.forecast.resolution.outcome).toBe("no");
  expect(exported.result.personal.probability).toBe(60);
  await panel.getByRole("button", { name: "Lock a prediction", exact: true }).click();
  await panel.getByLabel("What future event are you predicting?", { exact: true }).fill("Next year's demand rises");
  await panel.getByLabel("Exactly what would count as happened?", { exact: true }).fill("At least twenty percent growth next year.");
  await panel.getByLabel("Resolution deadline (UTC)", { exact: true }).fill("2099-12-31");
  await panel.getByRole("button", { name: "Save locked forecast", exact: true }).click();
  const second = panel.getByRole("region", { name: "Forecast Decision Lab", exact: true }).last();
  await second.getByRole("button", { name: "Turn this forecast into a decision", exact: true }).click();
  await expect(second.getByLabel("Common payoff unit", { exact: true })).toHaveValue("");
  await expect(second.getByLabel("Option 1 name", { exact: true })).toHaveValue("");
  await expect(lab.first().getByLabel("Option 1 name", { exact: true })).toHaveValue("Reserve");
});
