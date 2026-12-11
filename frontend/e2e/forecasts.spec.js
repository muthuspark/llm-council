import { openOptions } from "./options";
import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
const base = "http://127.0.0.1:8034";
let server;
const configure = state => fetch(`${base}/qa/state`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state) });
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  server = spawn(`${root}.venv/bin/python`, ["tests/serve_decision_e2e.py", "8034"], { cwd: root, stdio: "pipe" });
  await expect.poll(async () => { try { return (await fetch(`${base}/`)).status; } catch { return 0; } }).toBe(200);
});
test.afterAll(() => server?.kill());
test.beforeEach(async ({ page }) => {
  await configure({ mode: "normal", offline: false, slow: false, forecast_today: null, forecast_mode: "normal" });
  await page.route("http://localhost:8001/**", route => route.continue({ url: route.request().url().replace("http://localhost:8001", base) }));
  await page.goto("/");
});
async function start(page) {
  await page.getByLabel("Ask the council a question", { exact: true }).fill("Should we run a five-user pilot?");
  await page.getByRole("button", { name: "Send question to council" }).click();
  const panel = page.getByRole("region", { name: /^Prospective forecasts(?:, .+)?$/ }).first();
  await panel.getByRole("button", { name: "Lock a prediction", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Save locked forecast", exact: true })).toBeDisabled();
  await panel.getByLabel("What future event are you predicting?", { exact: true }).fill("The pilot succeeds");
  await panel.getByLabel("Exactly what would count as happened?", { exact: true }).fill("At least four of five invited users finish without help, per completion log.");
  await panel.getByLabel("Resolution deadline (UTC)", { exact: true }).fill("2099-01-01");
  await panel.getByLabel("Your probability (%)", { exact: true }).fill("73");
  return panel;
}
async function lock(panel) {
  await panel.getByRole("button", { name: "Save locked forecast", exact: true }).click();
  await expect(panel.getByText("LOCKED FORECAST · OPEN", { exact: true }).last()).toBeVisible();
}
async function due(page) {
  await configure({ forecast_today: "2099-01-01" });
  await page.clock.install({ time: new Date("2099-01-01T12:00:00Z") });
  await page.reload();
  expect(await page.evaluate(() => new Date().toISOString().slice(0, 10))).toBe("2099-01-01");
}

test("locked personal forecast, blind experts, outcome scores, ledger, export and phone journey", async ({ page }) => {
  const errors = [], failures = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", r => { if (r.status() >= 400) failures.push(`${r.status()} ${r.url()}`); });
  const panel = await start(page);
  await page.reload();
  await panel.getByRole("button", { name: "Lock a prediction", exact: true }).click();
  await expect(panel.getByLabel("Your probability (%)", { exact: true })).toHaveValue("73");
  await lock(panel);
  await expect(panel.getByRole("button", { name: "Save final resolution", exact: true })).toHaveCount(0);
  await panel.getByRole("button", { name: "Ask experts for forecasts", exact: true }).click();
  await panel.getByText("Independent expert probabilities and reasons", { exact: true }).click();
  await expect(panel.getByText(/Analyst: 80%/)).toBeVisible();
  await expect(panel.getByText(/Skeptic: 20%/)).toBeVisible();
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem("council.selected")));
  const saved = await (await fetch(`${base}/api/conversations/${id}`)).json();
  const original = saved.forecasts[0];
  expect(original.probability).toBe(73);
  const prompts = await (await fetch(`${base}/qa/prompts`)).json();
  const forecasts = prompts.filter(p => p.messages.at(-1).content.includes("FROZEN FORECAST CONTEXT"));
  expect(forecasts.length).toBeGreaterThan(1);
  forecasts.forEach(p => { expect(p.messages.at(-1).content).not.toContain('"probability": 73'); expect(p.messages.at(-1).content).not.toContain("Follow-up answer"); });
  await due(page);
  await panel.getByLabel("Observed outcome", { exact: true }).selectOption("yes");
  await panel.getByLabel("What happened, and what supports this outcome?", { exact: true }).fill("Four of five finished; the completion log contains the timestamps.");
  await page.reload();
  await expect(panel.getByLabel("Observed outcome", { exact: true })).toHaveValue("yes");
  await panel.getByRole("button", { name: "Save final resolution", exact: true }).click();
  await expect(panel.getByText("Your Brier error: 0.073 · Pool: 0.250", { exact: true })).toBeVisible();
  const ledger = page.getByRole("region", { name: /^Forecast ledger(?:, .+)?$/ });
  await openOptions(page);
  await ledger.getByRole("button", { name: /^Forecast ledger(?:, .+)?$/ }).click();
  await expect(ledger.getByText(/1 matched resolved events/)).toBeVisible();
  await ledger.getByLabel("Show forecasts", { exact: true }).selectOption("resolved");
  await page.getByRole("button", { name: /New conversation/ }).click();
  await ledger.getByRole("button", { name: /Open forecast in/ }).first().click();
  await expect(panel.locator(".commitment-record")).toBeFocused();
  const downloaded = page.waitForEvent("download");
  await panel.getByRole("button", { name: "Export forecast", exact: true }).click();
  const stream = await (await downloaded).createReadStream(); let body = "";
  for await (const chunk of stream) body += chunk;
  const record = JSON.parse(body);
  expect(record.baseline).toEqual(original.baseline);
  expect(record.round).toEqual(original.round);
  expect(record.resolution.outcome).toBe("yes");
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await panel.locator(".commitment-record").scrollIntoViewIfNeeded();
  await page.screenshot({ animations: "disabled", path: "/tmp/council-forecast-desktop.png" });
  await page.getByRole("button", { name: /Switch to dark theme/ }).click();
  await page.screenshot({ animations: "disabled", path: "/tmp/council-forecast-dark.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.locator(".sidebar").evaluate(e => e.getBoundingClientRect().right)).toBeLessThanOrEqual(0);
  await panel.getByRole("button", { name: "Export forecast", exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ animations: "disabled", path: "/tmp/council-forecast-phone.png" });
  expect(errors).toEqual([]); expect(failures).toEqual([]);
});

test("invalid deadlines, lost responses, offline saving, partial experts and ambiguous resolution", async ({ page }) => {
  const before = (await (await fetch(`${base}/api/forecasts`)).json()).summary.paired_count;
  const panel = await start(page);
  await panel.getByLabel("Resolution deadline (UTC)", { exact: true }).fill("2000-01-01");
  await panel.getByRole("button", { name: "Save locked forecast", exact: true }).click();
  await expect(panel.getByRole("alert")).toContainText("Choose a resolution date after today");
  await panel.getByLabel("Resolution deadline (UTC)", { exact: true }).fill("2099-01-01");
  await page.route("**/forecasts", async route => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fetch({ url: route.request().url().replace("http://localhost:8001", base) });
    return route.fulfill({ status: 502, json: { detail: "Response lost; retry safely." } });
  });
  await panel.getByRole("button", { name: "Save locked forecast", exact: true }).click();
  await expect(panel.getByRole("alert")).toContainText("Response lost");
  await page.unroute("**/forecasts");
  await lock(panel);
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem("council.selected")));
  expect((await (await fetch(`${base}/api/conversations/${id}`)).json()).forecasts).toHaveLength(1);
  await configure({ offline: true });
  await panel.getByRole("button", { name: "Ask experts for forecasts", exact: true }).click();
  await expect(panel.getByRole("alert")).toContainText("Ollama offline");
  await configure({ offline: false, forecast_mode: "partial" });
  await panel.getByRole("button", { name: "Ask experts for forecasts", exact: true }).click();
  await panel.getByText("Independent expert probabilities and reasons", { exact: true }).click();
  await expect(panel.getByText("skeptic: Unavailable", { exact: true })).toBeVisible();
  await expect(panel.getByText(/3\/4 estimates available/)).toBeVisible();
  await configure({ offline: true });
  await page.reload();
  await panel.getByRole("button", { name: "Lock a prediction", exact: true }).click();
  await panel.getByLabel("What future event are you predicting?", { exact: true }).fill("Second offline prediction");
  await panel.getByLabel("Exactly what would count as happened?", { exact: true }).fill("The logged count exceeds ten.");
  await panel.getByLabel("Resolution deadline (UTC)", { exact: true }).fill("2099-01-01");
  await lock(panel);
  await due(page);
  const first = panel.locator(".commitment-record").first();
  await first.getByLabel("Observed outcome", { exact: true }).selectOption("void");
  await first.getByLabel("What happened, and what supports this outcome?", { exact: true }).fill("The completion log was lost. We cannot resolve the criterion.");
  await first.getByRole("button", { name: "Save final resolution", exact: true }).click();
  await expect(first.getByText("Outcome: Unresolvable (excluded from scores)", { exact: true })).toBeVisible();
  const ledger = page.getByRole("region", { name: /^Forecast ledger(?:, .+)?$/ });
  await page.route("**/api/forecasts", route => route.fulfill({ json: { bad: true } }));
  await openOptions(page);
  await ledger.getByRole("button", { name: /^Forecast ledger(?:, .+)?$/ }).click();
  await expect(ledger.getByRole("alert")).toContainText("Could not read forecasts");
  await page.unroute("**/api/forecasts");
  await page.route("**/api/forecasts", route => route.fulfill({ json: { today: "2099-01-01", items: [{ id: "broken" }], summary: {} } }));
  await ledger.getByRole("button", { name: "Refresh forecast ledger", exact: true }).click();
  await expect(ledger.getByRole("alert")).toContainText("Could not read forecasts");
  await expect(page.getByRole("button", { name: "Send question to council", exact: true })).toBeVisible();
  await page.unroute("**/api/forecasts");
  await ledger.getByRole("button", { name: "Refresh forecast ledger", exact: true }).click();
  await expect(ledger.getByRole("alert")).toHaveCount(0);
  await expect(ledger.getByText(new RegExp(`${before} matched resolved events`))).toBeVisible();
});

test("conflicting resolution preserves observations and reload recovers exact saved record", async ({ page }) => {
  const panel = await start(page); await lock(panel); await due(page);
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem("council.selected")));
  const record = (await (await fetch(`${base}/api/conversations/${id}`)).json()).forecasts[0];
  const response = await fetch(`${base}/api/conversations/${id}/forecasts/${record.id}/resolve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ outcome: "no", observations: "Other tab: only two users completed." }) });
  expect(response.status).toBe(200);
  await panel.getByLabel("Observed outcome", { exact: true }).selectOption("yes");
  await panel.getByLabel("What happened, and what supports this outcome?", { exact: true }).fill("My conflicting observations stay in a draft");
  await panel.getByRole("button", { name: "Save final resolution", exact: true }).click();
  await expect(panel.getByRole("alert")).toContainText("already resolved");
  await expect(panel.getByLabel("What happened, and what supports this outcome?", { exact: true })).toHaveValue("My conflicting observations stay in a draft");
  await panel.getByRole("button", { name: "Reload forecasts", exact: true }).click();
  await expect(panel.getByText("Other tab: only two users completed.", { exact: true })).toBeVisible();
  await expect(panel.getByRole("alert")).toHaveCount(0);
});
