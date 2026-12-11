import { openOptions } from "./options";
import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
const base = "http://127.0.0.1:8030";
let server;
const configure = (state) => fetch(`${base}/qa/state`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state) });
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  server = spawn(`${root}.venv/bin/python`, ["tests/serve_decision_e2e.py", "8030"], { cwd: root, stdio: "pipe" });
  await expect.poll(async () => { try { return (await fetch(`${base}/`)).status; } catch { return 0; } }).toBe(200);
});
test.afterAll(() => server?.kill());
test.beforeEach(async ({ page }) => {
  await configure({ mode: "robustness", offline: false, slow: false });
  await page.route("http://localhost:8001/**", (route) => route.continue({ url: route.request().url().replace("http://localhost:8001", base) }));
  await page.goto("/");
});
async function create(page, { minimum = false, four = true } = {}) {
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
  await page.getByLabel("Ask the council a question", { exact: true }).fill("Compare these approaches and preserve expert disagreement about affordability.");
  await page.getByRole("button", { name: "Send question to council" }).click();
  const r = page.getByRole("region", { name: /^Decision Robustness(?:, .+)?$/ }).first();
  await r.getByRole("button", { name: "Test decision robustness" }).click();
  await expect(r.getByLabel("Robustness outcome")).toBeVisible();
  return r;
}

test("full council to robust compromise, worst-case reasons, reproducible export, reload, themes and phone", async ({ page }) => {
  const errors = [], failures = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) failures.push(r.url()); });
  const r = await create(page);
  await expect(r.getByLabel("Robustness outcome")).toContainText("Smallest worst-case sacrifice: Hybrid pilot.");
  await expect(r.getByLabel("Robustness outcome")).toContainText("1.00 fit points");
  await r.getByText("Hybrid pilot: 1.00 worst sacrifice", { exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(r.getByRole("heading", { name: "Skeptic: Build in-house ahead by 1.00" })).toBeVisible();
  await expect(r.getByText(/Hybrid pilot: Skeptic sees/).first()).toBeVisible();
  const lab = page.getByRole("region", { name: /^Decision Lab(?:, .+)?$/ }).first();
  await lab.getByLabel("Affordability priority").fill("0");
  await lab.getByLabel("Assessment view").selectOption("analyst");
  await expect(r.getByLabel("Robustness outcome")).toContainText("Hybrid pilot");
  await r.getByText("How this is calculated", { exact: true }).click();
  await expect(r.getByText(/Uniformly dominated options cannot win/)).toBeVisible();
  const downloadEvent = page.waitForEvent("download");
  await r.getByRole("button", { name: "Export robustness report" }).click();
  const stream = await (await downloadEvent).createReadStream();
  let body = ""; for await (const chunk of stream) body += chunk;
  const record = JSON.parse(body);
  expect(record.user_reports[0]).toContain("Compare these approaches");
  expect(record.method).toBe("expert-envelope-minimax-regret-v1");
  expect(record.inputs.decision.criteria[0].weight).toBe(5);
  expect(record.minimax).toEqual(["Hybrid pilot"]);
  expect(record.rows[2].witnesses[0].expert).toBe("skeptic");
  await page.reload();
  await r.getByRole("button", { name: "Test decision robustness" }).click();
  await expect(r.getByLabel("Robustness outcome")).toContainText("1.00 fit points");
  const result = page.locator(".council-result").first();
  await result.getByRole("tab", { name: /^Perspectives/ }).click();
  await expect(result.locator(".individual-answer")).toBeVisible();
  await result.getByRole("tab", { name: /^How they compared/ }).click();
  await expect(result.getByText(/Both assessments expose/).first()).toBeVisible();
  await result.getByRole("tab", { name: "Answer", exact: true }).click();
  await r.getByRole("heading", { name: "Does the choice survive disagreement?" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-robustness-desktop.png" });
  await page.getByRole("button", { name: /Switch to dark theme/ }).click();
  await r.getByRole("button", { name: "Export robustness report" }).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  await page.screenshot({ path: "/tmp/council-robustness-dark.png" });
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.locator(".sidebar").evaluate((el) => el.getBoundingClientRect().right)).toBeLessThanOrEqual(0);
  await r.getByLabel("Robustness outcome").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-robustness-phone.png" });
  expect(errors).toEqual([]); expect(failures).toEqual([]);
});

test("failed request retry, offline inspection, robust best, unknowns, missing experts, unresolved and blocked gates", async ({ page }) => {
  await configure({ mode: "guaranteed" });
  const r = await create(page, { four: false });
  await expect(r.getByLabel("Robustness outcome")).toContainText("Never worse within these judgments: Keep current tool.");
  await page.reload();
  await page.route("**/answers/*/robustness", (route) => route.fulfill({ status: 503, json: { detail: "Temporary inspection failure" } }));
  await r.getByRole("button", { name: "Test decision robustness" }).click();
  await expect(r.getByRole("alert")).toContainText("Temporary inspection failure");
  await page.unroute("**/answers/*/robustness");
  await configure({ offline: true });
  await r.getByRole("button", { name: "Retry robustness check" }).click();
  await expect(r.getByLabel("Robustness outcome")).toContainText("Never worse");
  await page.getByRole("button", { name: /^New conversation/ }).click();
  await configure({ mode: "unknown", offline: false });
  let next = await create(page, { four: false });
  await expect(next.getByLabel("Robustness comparison").getByRole("row").filter({ hasText: "Keep current tool" })).toContainText("2.50–5.00");
  await next.getByText(/Keep current tool: .* worst sacrifice/).click();
  await expect(next.getByText(/unknown low/).first()).toBeVisible();
  await page.getByRole("button", { name: /^New conversation/ }).click();
  await configure({ mode: "partial" });
  next = await create(page, { minimum: true, four: false });
  await expect(next.getByLabel("Robustness outcome")).toContainText("No option clears");
  await expect(next.getByText(/Missing experts:/)).toContainText("Skeptic");
  await expect(next.getByLabel("Robustness comparison")).toContainText("Requirement unresolved");
  await expect(next.getByLabel("Robustness comparison")).toContainText("Below required minimum");
  // Invalid answer indices are handled by the real API without mutating the decision.
  const list = await (await fetch(`${base}/api/conversations`)).json();
  expect((await fetch(`${base}/api/conversations/${list[0].id}/answers/-1/robustness`)).status).toBe(422);
});
