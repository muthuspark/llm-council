import { openOptions } from "./options";
import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import process from "node:process";
const root = fileURLToPath(new URL("../../", import.meta.url));
let server;
test.describe.configure({ mode: "serial" });
const state = async (data) => fetch("http://127.0.0.1:8021/qa/state", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
test.beforeAll(async () => {
  server = spawn(`${root}.venv/bin/python`, ["tests/serve_interview_e2e.py"], { cwd: root, stdio: "pipe" });
  server.stderr.on("data", (data) => process.stderr.write(data));
  await expect.poll(async () => { try { return (await fetch("http://127.0.0.1:8021/")).status; } catch { return 0; } }).toBe(200);
});
test.afterAll(() => server?.kill());
test.beforeEach(async ({ page }) => {
  await state({ malformed: false, no_questions: false, inference_fail: false });
  await page.addInitScript(() => localStorage.setItem("council.local.experts", JSON.stringify(["analyst", "skeptic"])));
  await page.route("http://localhost:8001/**", (route) => route.continue({ url: route.request().url().replace("http://localhost:8001", "http://127.0.0.1:8021") }));
  await page.goto("/");
});
const panel = (page) => page.getByRole("region", { name: /^Council interview(?:, .+)?$/ });
const run = (page) => panel(page).getByRole("button", { name: "Deliberate with these answers" });
async function start(page) {
  await page.locator("#composer").fill("Should we build a platform or run a pilot?");
  await openOptions(page);
  await page.getByRole("button", { name: "Ask me questions first", exact: true }).click();
  await expect(page.getByRole("heading", { name: "What could change the advice?" })).toBeVisible();
}
async function answer(page) {
  await panel(page).getByRole("textbox").first().fill("six weeks of runway");
  await panel(page).getByRole("checkbox").last().check();
}

test("reload drafts, explicit unknown, all-stage deliberation, follow-up, export and immutable history", async ({ page }) => {
  const errors = [], failed = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => { if (e.type() === "error") errors.push(e.text()); });
  page.on("response", (r) => { if (r.status() >= 400) failed.push(r.status()); });
  await start(page);
  await expect(run(page)).toBeDisabled();
  await panel(page).getByRole("textbox").first().fill("   ");
  await panel(page).getByRole("checkbox").last().check();
  await expect(run(page)).toBeDisabled();
  await answer(page);
  await page.locator(".messages-scroll").evaluate((e) => { e.scrollTop = 0; });
  await page.screenshot({ path: "/tmp/council-interview-desktop.png", fullPage: true });
  await page.reload();
  await expect(panel(page).getByRole("textbox").first()).toHaveValue("six weeks of runway");
  await expect(panel(page).getByRole("checkbox").last()).toBeChecked();
  await run(page).click();
  await expect(page.locator(".final-answer")).toContainText("Interview-informed recommendation");
  await expect(page.locator(".council-interview")).toHaveCount(0);
  await page.getByText("Council interview (2 questions)", { exact: true }).click();
  await expect(page.locator(".interview-record")).toContainText("Unknown. Keep this uncertainty open.");
  await expect(page.locator(".interview-record")).toContainText("six weeks of runway");
  const result = page.locator(".council-result").last();
  await result.getByRole("tab", { name: "Perspectives" }).click();
  await expect(result.locator(".individual-answer")).toContainText("six weeks");
  await result.getByRole("tab", { name: "How they compared" }).click();
  await expect(result).toContainText("interview changes viable scope");
  const prompts = await (await fetch("http://127.0.0.1:8021/qa/interview-prompts")).json();
  expect(prompts.filter((p) => p.includes("COUNCIL INTERVIEW RECORD") && p.includes("six weeks of runway")).length).toBeGreaterThanOrEqual(5);
  await page.locator("#composer").fill("What should we do next?");
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(page.locator(".council-result")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Explore an alternative from this answer" }).last()).toBeEnabled();
  await page.reload();
  await page.getByText("Council interview (2 questions)", { exact: true }).click();
  await expect(page.locator(".interview-record")).toContainText("six weeks of runway");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export conversation" }).click();
  let text = "";
  for await (const chunk of await (await download).createReadStream()) text += chunk;
  expect(text).toContain("Council interview");
  expect(text).toContain('"answer": null');
  expect(errors).toEqual([]);
  expect(failed).toEqual([]);
});

test("failure recovery, keyboard retry, stale evidence, mobile layout and themes", async ({ page }) => {
  await page.route("**/interview", (route) => route.fulfill({ status: 503, json: { detail: "Model temporarily unavailable" } }), { times: 1 });
  await page.locator("#composer").fill("Should we build a platform or run a pilot?");
  await openOptions(page);
  await page.getByRole("button", { name: "Ask me questions first", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Model temporarily unavailable");
  await expect(page.locator("#composer")).toHaveValue("Should we build a platform or run a pilot?");
  await start(page);
  await answer(page);
  await page.route("**/interview/*", (route) => route.fulfill({ status: 503, json: { detail: "Storage unavailable" } }), { times: 1 });
  await run(page).click();
  await expect(panel(page).getByRole("alert")).toContainText("Storage unavailable");
  await expect(panel(page).getByRole("textbox").first()).toHaveValue("six weeks of runway");
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.locator(".sidebar").evaluate((e) => e.getBoundingClientRect().right)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "/tmp/council-interview-mobile.png", fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await page.screenshot({ path: "/tmp/council-interview-dark.png", fullPage: true });
  await run(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".final-answer")).toContainText("Interview-informed recommendation");
  await expect(page.getByRole("button", { name: "Explore an alternative from this answer" })).toBeEnabled();
  await start(page);
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem("council.selected")));
  await fetch(`http://127.0.0.1:8021/api/conversations/${id}/sources`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "New fact", text: "New budget" }) });
  await panel(page).getByRole("checkbox").first().check();
  await panel(page).getByRole("checkbox").last().check();
  await run(page).click();
  await expect(panel(page).getByRole("alert")).toContainText("changed");
  await openOptions(page);
  await page.getByRole("button", { name: "Ask me questions first", exact: true }).click();
  await expect(panel(page).getByRole("alert")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".messages-scroll").evaluate((e) => { e.scrollTop = 0; });
  await expect.poll(() => page.locator(".sidebar").evaluate((e) => e.getBoundingClientRect().right)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "/tmp/council-interview-mobile-top.png", fullPage: true });
});

test("malformed responses fail honestly; no-question interviews allow deliberation", async ({ page }) => {
  await state({ malformed: true });
  await page.locator("#composer").fill("Launch a pilot?");
  await openOptions(page);
  await page.getByRole("button", { name: "Ask me questions first", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("No expert returned a valid interview");
  await expect(page.locator(".council-interview")).toHaveCount(0);
  await state({ malformed: false, no_questions: true });
  await start(page);
  await expect(panel(page)).toContainText("no consequential gap");
  await expect(run(page)).toBeEnabled();
  await run(page).click();
  await expect(page.locator(".final-answer")).toContainText("Interview-informed recommendation");
});

test("Decision Lab uses the saved interview brief even if the composer setup changes", async ({ page }) => {
  await openOptions(page);
  await page.getByRole("button", { name: "Compare options", exact: true }).click();
  await page.getByLabel("Option 1", { exact: true }).fill("Pilot");
  await page.getByLabel("Option 2", { exact: true }).fill("Platform");
  await page.getByLabel("Criterion 1", { exact: true }).fill("Cost");
  await page.getByLabel("Criterion 2", { exact: true }).fill("Speed");
  await page.getByLabel("Required minimum for criterion 2", { exact: true }).selectOption("4");
  await start(page);
  await expect(panel(page)).toContainText("saved Decision Lab options and criteria");
  await answer(page);
  await page.getByLabel("Option 1", { exact: true }).fill("Changed draft only");
  await page.getByLabel("Required minimum for criterion 2", { exact: true }).selectOption("");
  await run(page).click();
  await expect(page.getByRole("heading", { name: "Original priority result" })).toBeVisible();
  const lab = page.getByRole("region", { name: /^Decision Lab(?:, .+)?$/ });
  await expect(lab).toContainText("Pilot");
  await expect(lab).not.toContainText("Changed draft only");
  await expect(lab.getByText("Required ≥ 4/5", { exact: true })).toBeVisible();
  await expect(lab.getByRole("status", { name: "Decision outcome" })).toContainText("No option clears");
  await expect(page.locator(".final-answer")).toContainText("six weeks");
  await page.getByText("Council interview (2 questions)", { exact: true }).click();
  await expect(page.locator(".interview-record")).toContainText("six weeks of runway");
});


test("accepted inference failure preserves the interview and retries without regenerating questions", async ({ page }) => {
  await start(page);
  await answer(page);
  await state({ inference_fail: true });
  await run(page).click();
  await expect(page.locator(".error-banner")).toContainText("All local experts failed");
  await expect(panel(page).getByRole("textbox").first()).toHaveValue("six weeks of runway");
  await expect(panel(page).getByRole("checkbox").last()).toBeChecked();
  await page.reload();
  await expect(run(page)).toBeEnabled();
  await state({ inference_fail: false });
  await run(page).click();
  await expect(page.locator(".final-answer").last()).toContainText("Interview-informed recommendation");
  await expect(page.locator(".council-interview")).toHaveCount(0);
  await expect(page.locator(".interview-record")).toHaveCount(2);
});
