import { openOptions } from "./options";
import { test, expect } from "@playwright/test";
import process from "node:process";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
const base = "http://127.0.0.1:8035";
let server;
const post = (path, data) => fetch(`${base}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  server = spawn(`${root}.venv/bin/python`, ["tests/serve_backtest_e2e.py", "8035"], { cwd: root, stdio: "pipe" });
  server.stderr.on("data", d => process.stderr.write(d));
  await expect.poll(async () => { try { return (await fetch(`${base}/`)).status; } catch { return 0; } }).toBe(200);
});
test.afterAll(() => server?.kill());
test.beforeEach(async ({ page }) => {
  await post("/qa/state", { offline: false, forecast_today: null });
  await page.route("http://localhost:8001/**", route => route.continue({ url: route.request().url().replace("http://localhost:8001", base) }));
  await page.goto("/");
});
async function openLab(page) {
  await openOptions(page);
  await page.getByRole("button", { name: /^Forecast ledger(?:, .+)?$/ }).click();
  await page.getByRole("button", { name: "Backtest a council lineup", exact: true }).click();
  return page.getByRole("region", { name: /^Council Backtest Lab(?:, .+)?$/ });
}

test("full question to forecast to resolved outcome to lineup replay", async ({ page }) => {
  const errors = [], failures = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", r => { if (r.status() >= 400) failures.push(`${r.status()} ${r.url()}`); });
  await page.getByLabel("Ask the council a question", { exact: true }).fill("Should we run a five-user pilot?");
  await page.getByRole("button", { name: "Send question to council", exact: true }).click();
  const panel = page.getByRole("region", { name: /^Prospective forecasts(?:, .+)?$/ }).first();
  await panel.getByRole("button", { name: "Lock a prediction", exact: true }).click();
  await panel.getByLabel("What future event are you predicting?", { exact: true }).fill("Pilot completes");
  await panel.getByLabel("Exactly what would count as happened?", { exact: true }).fill("Four out of five finish unaided.");
  await panel.getByLabel("Resolution deadline (UTC)", { exact: true }).fill("2099-01-01");
  await panel.getByLabel("Your probability (%)", { exact: true }).fill("60");
  await panel.getByRole("button", { name: "Save locked forecast", exact: true }).click();
  await panel.getByRole("button", { name: "Ask experts for forecasts", exact: true }).click();
  await expect(panel.getByText(/4\/4 estimates available/)).toBeVisible();
  const lab = await openLab(page);
  await expect(lab.getByText(/0 matched resolved events/)).toBeVisible();
  await post("/qa/state", { forecast_today: "2099-01-01", offline: true });
  await page.clock.install({ time: new Date("2099-01-01T12:00:00Z") });
  await page.reload();
  await panel.getByLabel("Observed outcome", { exact: true }).selectOption("yes");
  await panel.getByLabel("What happened, and what supports this outcome?", { exact: true }).fill("Four participants completed, according to the saved log.");
  await panel.getByRole("button", { name: "Save final resolution", exact: true }).click();
  await openLab(page);
  await expect(lab.getByText(/1 matched resolved events/)).toBeVisible();
  for (const box of await lab.getByRole("checkbox").all()) await box.uncheck();
  await lab.getByRole("checkbox", { name: /^Analyst/ }).check();
  await lab.getByRole("button", { name: "Replay selected lineup", exact: true }).click();
  await expect(lab.getByRole("row", { name: "Selected lineup 0.040" })).toBeVisible();
  expect(errors).toEqual([]); expect(failures).toEqual([]);
});

test("configuration drift, matched cohorts, contributions, export, offline and responsive audit", async ({ page }) => {
  const seeded = await (await post("/qa/backtest-fixture", {})).json();
  await post("/qa/state", { offline: true });
  const before = await (await fetch(`${base}/api/conversations/${seeded.id}`)).json();
  const errors = [], failures = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", r => { if (r.status() >= 400) failures.push(r.status()); });
  const lab = await openLab(page);
  await expect(lab.getByText(/0 matched resolved events/)).toBeVisible();
  const boxes = lab.getByRole("checkbox");
  for (const box of await boxes.all()) await box.uncheck();
  await expect(lab.getByRole("button", { name: "Replay selected lineup", exact: true })).toBeDisabled();
  await expect(lab.getByRole("button", { name: "Export backtest report", exact: true })).toHaveCount(0);
  const settings = lab.locator(".backtest-config");
  const analyst = settings.filter({ has: page.locator("pre", { hasText: '"system_prompt": "analyst v1"' }) });
  await analyst.getByRole("checkbox").check();
  await lab.getByRole("button", { name: "Replay selected lineup", exact: true }).click();
  await expect(lab.getByText(/2 matched resolved events/)).toBeVisible();
  const scores = lab.getByRole("region", { name: /^Matched lineup scores(?:, .+)?$/ });
  await expect(scores.getByRole("row", { name: "Your locked prediction 0.160" })).toBeVisible();
  await expect(scores.getByRole("row", { name: "Full identifiable expert pool 0.250" })).toBeVisible();
  await expect(scores.getByRole("row", { name: "Selected lineup 0.040" })).toBeVisible();
  await lab.getByText("Did adding each expert help the full pool?", { exact: true }).click();
  await expect(lab.getByRole("region", { name: /^Expert contribution scores(?:, .+)?$/ })).toContainText("+0.390");
  await lab.getByText(/Why forecasts were excluded/).click();
  await expect(lab.getByText("Event changed: Selected lineup incomplete", { exact: true })).toBeVisible();
  await lab.getByText(/Audit matched events/).click();
  await expect(lab.getByText("Four completions", { exact: false }).first()).toBeVisible();
  const download = page.waitForEvent("download");
  await lab.getByRole("button", { name: "Export backtest report", exact: true }).click();
  const stream = await (await download).createReadStream(); let body = "";
  for await (const chunk of stream) body += chunk;
  const exported = JSON.parse(body);
  expect(exported.matched_count).toBe(2); expect(exported.lineup_brier).toBeCloseTo(.04);
  expect(exported.eligible_events).toHaveLength(4); // Includes the earlier end-to-end resolved forecast.
  expect(exported.events.map(e => e.id)).toEqual(["one", "two"]);
  expect(exported.excluded.some(e => e.reason === "Unresolvable")).toBe(true);
  await lab.getByRole("button", { name: "Inspect source forecast in Backtest audit", exact: true }).first().click();
  await expect(page.locator("#forecast-one")).toBeFocused();
  expect(await (await fetch(`${base}/api/conversations/${seeded.id}`)).json()).toEqual(before);
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await lab.getByText("Did adding each expert help the full pool?", { exact: true }).scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await lab.getByRole("heading").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-backtest-desktop.png", animations: "disabled" });
  await page.getByRole("button", { name: /Switch to dark theme/ }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await lab.getByRole("heading").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-backtest-phone.png", animations: "disabled" });
  expect(errors).toEqual([]); expect(failures).toEqual([]);
});

test("failed replay preserves lineup, malformed data is recoverable, reload resets explicitly", async ({ page }) => {
  const lab = await openLab(page);
  await expect(lab.getByRole("checkbox").first()).toBeVisible();
  const boxes = await lab.getByRole("checkbox").all();
  for (const box of boxes) await box.uncheck();
  await boxes[0].check();
  await page.route("**/api/forecasts/backtest", route => route.fulfill({ status: 503, json: { detail: "Temporary storage error. Retry." } }));
  await lab.getByRole("button", { name: "Replay selected lineup", exact: true }).click();
  await expect(lab.getByRole("alert")).toContainText("Temporary storage error");
  await expect(boxes[0]).toBeChecked();
  await page.unroute("**/api/forecasts/backtest");
  await lab.getByRole("button", { name: "Replay selected lineup", exact: true }).click();
  await expect(lab.getByRole("alert")).toHaveCount(0);
  await page.route("**/api/forecasts/backtest", route => route.fulfill({ json: { method: "council-backtest-v1", events: null } }));
  await lab.getByRole("button", { name: "Reload backtest and reset lineup", exact: true }).click();
  await expect(lab.getByRole("alert")).toContainText("Could not read the backtest");
  await page.unroute("**/api/forecasts/backtest");
  await lab.getByRole("button", { name: "Reload backtest and reset lineup", exact: true }).click();
  await expect(lab.getByRole("alert")).toHaveCount(0);
  await expect(lab.getByRole("checkbox").first()).toBeChecked();
});
