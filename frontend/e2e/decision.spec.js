import { openOptions } from "./options";
import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import process from "node:process";
const root = fileURLToPath(new URL("../../", import.meta.url));
let server;
const configure = (state) =>
  fetch("http://127.0.0.1:8014/qa/state", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state),
  });
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  server = spawn(`${root}.venv/bin/python`, ["tests/serve_decision_e2e.py"], {
    cwd: root,
    stdio: "pipe",
  });
  server.stderr.on("data", (data) => process.stderr.write(data));
  await expect
    .poll(async () => {
      try {
        return (await fetch("http://127.0.0.1:8014/")).status;
      } catch {
        return 0;
      }
    })
    .toBe(200);
});
test.afterAll(() => server?.kill());
test.beforeEach(async ({ page }) => {
  await configure({ mode: "normal", slow: false, offline: false });
  await page.route("http://localhost:8001/**", (route) =>
    route.continue({
      url: route
        .request()
        .url()
        .replace("http://localhost:8001", "http://127.0.0.1:8014"),
    }),
  );
  await page.goto("/");
});
async function setup(page) {
  await openOptions(page);
  await page
    .getByRole("button", { name: "Compare options", exact: true })
    .click();
  await page.getByLabel("Option 1", { exact: true }).fill("Keep current tool");
  await page.getByLabel("Option 2", { exact: true }).fill("Build in-house");
  await page.getByLabel("Criterion 1", { exact: true }).fill("Affordability");
  await page.getByLabel("Criterion 2", { exact: true }).fill("Flexibility");
  await page.getByLabel("Priority for criterion 1", { exact: true }).fill("7");
  await page.getByLabel("Priority for criterion 2", { exact: true }).fill("3");
  await page
    .getByLabel("Ask the council a question", { exact: true })
    .fill(
      "Which tool should we choose? The current tool costs nothing; a custom build is flexible but expensive.",
    );
}
async function run(page) {
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(
    page.getByRole("heading", { name: "Original priority result" }).last(),
  ).toBeVisible();
  return page.getByRole("region", { name: /^Decision Lab(?:, .+)?$/ }).last();
}
test("complete journey: independent assessments, change priorities, inspect evidence, export, reload, normal follow-up", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openOptions(page);
  await page.getByText("Evidence brief", { exact: false }).first().click();
  await page.getByLabel("Source name", { exact: true }).fill("Costs");
  await page
    .getByLabel("Source text", { exact: true })
    .fill("Current tool costs nothing.");
  await page.getByRole("button", { name: "Save source", exact: true }).click();
  await setup(page);
  const lab = await run(page);
  await expect(
    lab.getByRole("status", { name: "Decision outcome" }),
  ).toHaveText("Keep current tool leads on these priorities.");
  let calls = 0;
  page.on("request", (req) => {
    if (req.url().includes("/message")) calls++;
  });
  await lab
    .getByRole("button", {
      name: "Set Flexibility to 8/10: Build in-house leads",
      exact: true,
    })
    .click();
  await expect(
    lab.getByRole("status", { name: "Decision outcome" }),
  ).toHaveText("Build in-house leads on these priorities.");
  expect(calls).toBe(0);
  await lab
    .getByRole("button", {
      name: "Inspect Keep current tool, Affordability",
      exact: true,
    })
    .click();
  await expect(lab.getByText("Analyst · 5/5", { exact: true })).toBeVisible();
  await lab.getByRole("link", { name: "S1:L1", exact: true }).first().click();
  await expect(page.locator("#evidence-1-S1-L1")).toBeFocused();
  await lab
    .getByLabel("Assessment view", { exact: true })
    .selectOption("skeptic");
  await expect(lab.getByText("Analyst · 5/5", { exact: true })).toHaveCount(0);
  await lab.getByRole("button", { name: "Reset exploration" }).click();
  await expect(lab.getByLabel("Flexibility priority")).toHaveValue("3");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export conversation" }).click();
  const stream = await (await download).createReadStream();
  let text = "";
  for await (const chunk of stream) text += chunk;
  expect(text).toContain("Decision Lab: original brief");
  expect(text).toContain('"weight": 7');
  expect(text).toContain("Affordability: 5/5");
  await page.reload();
  await expect(
    lab.getByRole("status", { name: "Decision outcome" }),
  ).toHaveText("Keep current tool leads on these priorities.");
  await openOptions(page);
  await expect(
    page.getByRole("button", { name: "Ask a question", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByLabel("Ask a follow-up question", { exact: true })
    .fill("What should I test first?");
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(
    page.getByRole("heading", { name: "Follow-up answer" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: /^Decision Lab(?:, .+)?$/ }),
  ).toHaveCount(1);
  expect(errors).toEqual([]);
});
test("validation, draft recovery, unknowns, zeros, keyboard priorities and responsive layout", async ({
  page,
}) => {
  await setup(page);
  await page.getByLabel("Option 2", { exact: true }).fill("KEEP current TOOL");
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(page.getByRole("alert")).toContainText("distinct");
  await page.reload();
  await expect(page.getByLabel("Option 2", { exact: true })).toHaveValue(
    "KEEP current TOOL",
  );
  await page.getByLabel("Option 2", { exact: true }).fill("Build in-house");
  await configure({ mode: "unknown" });
  const lab = await run(page);
  await lab.getByLabel("Affordability priority").focus();
  await page.keyboard.press("Home");
  await lab.getByLabel("Flexibility priority").focus();
  await page.keyboard.press("Home");
  await expect(
    lab.getByRole("status", { name: "Decision outcome" }),
  ).toContainText("at least one priority");
  await page.keyboard.press("End");
  await expect(
    lab.getByRole("status", { name: "Decision outcome" }),
  ).toContainText("Missing evidence");
  await lab
    .getByRole("button", {
      name: "Inspect Keep current tool, Flexibility",
      exact: true,
    })
    .click();
  await expect(
    lab.getByText("Analyst · Unknown", { exact: true }),
  ).toBeVisible();
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      await lab.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      page
        .locator(".sidebar")
        .evaluate((el) => el.getBoundingClientRect().right),
    )
    .toBeLessThanOrEqual(0);
  await page.screenshot({ path: "/tmp/council-decision-phone.png" });
});
test("invalid model output, retry, missing expert and failed synthesis retain the assessment record", async ({
  page,
}) => {
  await setup(page);
  await configure({ mode: "malformed" });
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "No complete decision assessments",
  );
  await expect(
    page.getByRole("region", { name: /^Decision Lab(?:, .+)?$/ }),
  ).toHaveCount(0);
  await configure({ mode: "partial" });
  await openOptions(page);
  await page
    .getByRole("button", { name: "Compare options", exact: true })
    .click();
  await page
    .getByLabel("Ask a follow-up question", { exact: true })
    .fill("Try the same comparison again.");
  const lab = await run(page);
  await expect(lab.getByText(/Missing assessments: Skeptic/)).toBeVisible();
  await configure({ mode: "moderator" });
  await openOptions(page);
  await page
    .getByRole("button", { name: "Compare options", exact: true })
    .click();
  await page
    .getByLabel("Ask a follow-up question", { exact: true })
    .fill("Review these trade-offs again.");
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(page.getByText("Needs attention", { exact: true })).toHaveCount(
    2,
  );
  await expect(
    page.getByRole("region", { name: /^Decision Lab(?:, .+)?$/ }),
  ).toHaveCount(2);
  await page.reload();
  await expect(
    page.getByRole("region", { name: /^Decision Lab(?:, .+)?$/ }),
  ).toHaveCount(2);
});

test("offline drafts, maximum setup, stopping and retry preserve work", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("button", { name: "Add option", exact: true }).click();
  await page.getByLabel("Option 3", { exact: true }).fill("Buy a tool");
  await page.getByRole("button", { name: "Add option", exact: true }).click();
  await page.getByLabel("Option 4", { exact: true }).fill("Do nothing");
  await expect(
    page.getByRole("button", { name: "Add option", exact: true }),
  ).toHaveCount(0);
  for (let i = 3; i <= 5; i++) {
    await page
      .getByRole("button", { name: "Add criterion", exact: true })
      .click();
    await page
      .getByLabel(`Criterion ${i}`, { exact: true })
      .fill(`Criterion ${i}`);
  }
  await expect(
    page.getByRole("button", { name: "Add criterion", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Remove option 3", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Remove option 3", exact: true })
    .click();
  for (let i = 5; i >= 3; i--)
    await page
      .getByRole("button", { name: `Remove criterion ${i}`, exact: true })
      .click();
  await configure({ offline: true });
  await page.reload();
  await expect(page.getByLabel("Option 1", { exact: true })).toHaveValue(
    "Keep current tool",
  );
  await expect(
    page.getByRole("button", { name: "Send question to council" }),
  ).toBeDisabled();
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await configure({ offline: false, slow: true });
  await page.reload();
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(
    page.getByRole("button", { name: "Stop council" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Stop council" }).click();
  await expect(page.getByText("Stopped", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Stopped", { exact: true })).toBeVisible();
  await configure({ slow: false });
  await openOptions(page);
  await page
    .getByRole("button", { name: "Compare options", exact: true })
    .click();
  await expect(page.getByLabel("Option 1", { exact: true })).toHaveValue(
    "Keep current tool",
  );
  await page
    .getByLabel("Ask a follow-up question", { exact: true })
    .fill("Retry this comparison.");
  await run(page);
});

test("full matrix supports all 20 ratings and keyboard scrolling on a phone", async ({
  page,
}) => {
  await setup(page);
  for (let i = 3; i <= 4; i++) {
    await page.getByRole("button", { name: "Add option", exact: true }).click();
    await page
      .getByLabel(`Option ${i}`, { exact: true })
      .fill(`Alternative ${i}`);
  }
  for (let i = 3; i <= 5; i++) {
    await page
      .getByRole("button", { name: "Add criterion", exact: true })
      .click();
    await page
      .getByLabel(`Criterion ${i}`, { exact: true })
      .fill(`Desired outcome ${i}`);
  }
  const lab = await run(page);
  await expect(lab.locator(".decision-cell")).toHaveCount(20);
  await page.setViewportSize({ width: 390, height: 844 });
  const scroll = lab.getByRole("region", {
    name: "Option comparison, scroll horizontally on small screens",
  });
  await scroll.focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => scroll.evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(0);
  await lab
    .getByRole("button", {
      name: "Inspect Alternative 4, Desired outcome 5",
      exact: true,
    })
    .click();
  await expect(
    lab.getByRole("heading", { name: "Alternative 4 · Desired outcome 5" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("required minima block the weighted winner, survive drafts and export, and resist priority changes", async ({ page }) => {
  const errors = [], failures = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", r => { if (r.status() >= 400) failures.push(r.status()); });
  await setup(page);
  await page.getByLabel("Required minimum for criterion 2", { exact: true }).selectOption("3");
  await page.reload();
  await expect(page.getByLabel("Required minimum for criterion 2", { exact: true })).toHaveValue("3");
  const lab = await run(page);
  await expect(lab.getByRole("status", { name: "Decision outcome" })).toContainText("Build in-house leads");
  await expect(lab.getByText("Below required minimum", { exact: true })).toHaveCount(1);
  await expect(lab.getByText("Meets assessed minima", { exact: true })).toHaveCount(1);
  await lab.getByLabel("Flexibility priority", { exact: true }).focus();
  await page.keyboard.press("Home");
  await expect(lab.getByRole("status", { name: "Decision outcome" })).toContainText("Build in-house leads");
  await lab.getByRole("button", { name: "Inspect Keep current tool, Flexibility", exact: true }).click();
  await expect(lab.getByText(/A single below-minimum judgment/)).toBeVisible();
  await expect(lab.getByText("Analyst · 1/5", { exact: true })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export conversation" }).click();
  let text = "";
  for await (const chunk of await (await download).createReadStream()) text += chunk;
  expect(text).toContain('"minimum": 3');
  expect(text).toContain("minimum 3/5; blocked");
  await page.reload();
  await expect(lab.getByText("Required ≥ 3/5", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Required minima", exact: true })).toBeVisible();
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await lab.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-requirements-desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.locator(".sidebar").evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(0);
  await lab.scrollIntoViewIfNeeded();
  await lab.locator(".decision-table").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-requirements-phone.png" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "Switch to dark theme", exact: true }).click();
  await lab.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-requirements-dark.png" });
  expect(errors).toEqual([]);
  expect(failures).toEqual([]);
});

test("missing experts cannot clear requirements and all-blocked options offer no leader", async ({ page }) => {
  await setup(page);
  await page.getByLabel("Required minimum for criterion 2", { exact: true }).selectOption("5");
  let lab = await run(page);
  await expect(lab.getByRole("status", { name: "Decision outcome" })).toContainText("No option clears");
  await openOptions(page);
  await page.getByRole("button", { name: "Compare options", exact: true }).click();
  await page.getByLabel("Required minimum for criterion 2", { exact: true }).selectOption("3");
  await page.getByLabel("Ask a follow-up question", { exact: true }).fill("Compare with one expert unavailable.");
  await configure({ mode: "partial" });
  await run(page);
  lab = page.getByRole("region", { name: /^Decision Lab(?:, .+)?$/ }).last();
  await expect(lab.getByRole("status", { name: "Decision outcome" })).toContainText("No eligible leader");
  await expect(lab.getByText("Requirement unresolved", { exact: true })).toHaveCount(1);
  await expect(lab.getByText(/Missing assessments: Skeptic/)).toBeVisible();
});


test("unknown required ratings stay unresolved rather than inheriting the known-score average", async ({ page }) => {
  await setup(page);
  await configure({ mode: "unknown" });
  await page.getByLabel("Required minimum for criterion 2", { exact: true }).selectOption("1");
  const lab = await run(page);
  await expect(lab.getByText("Requirement unresolved", { exact: true })).toHaveCount(1);
  await expect(lab.getByRole("status", { name: "Decision outcome" })).toContainText("No eligible leader");
  await lab.getByRole("button", { name: "Inspect Keep current tool, Flexibility", exact: true }).click();
  await expect(lab.getByText("Analyst · Unknown", { exact: true })).toBeVisible();
});

test("decision revisions flip assessed eligibility, preserve the original, chain, reload and export", async ({ page }) => {
  const errors = [], failures = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", r => { if (r.status() >= 400) failures.push(`${r.status()} ${r.url()}`); });
  await openOptions(page);
  await page.locator(".evidence-brief summary").first().click();
  await page.getByLabel("Source name", { exact: true }).fill("Original quote");
  await page.getByLabel("Source text", { exact: true }).fill("The current tool is free. The build is expensive.");
  await page.getByRole("button", { name: "Save source", exact: true }).click();
  await setup(page);
  await page.getByLabel("Required minimum for criterion 1", { exact: true }).selectOption("4");
  await run(page);
  const lab = page.getByRole("region", { name: /^Decision Lab(?:, .+)?$/ }).first();
  await expect(lab.getByRole("status", { name: "Decision outcome" })).toContainText("Keep current tool leads");
  const form = page.getByRole("region", { name: /^Reassess this decision(?:, .+)?$/ }).first();
  await form.getByRole("button", { name: "Reassess with new evidence", exact: true }).click();
  await form.getByLabel("What did you learn or what changed?", { exact: true }).fill("  ");
  await expect(form.getByRole("button", { name: "Reassess saved comparison", exact: true })).toBeDisabled();
  await form.getByLabel("What did you learn or what changed?", { exact: true }).fill("A supplier estimate shows the build is now affordable; the current tool added a fee.");
  await page.reload();
  await expect(form.getByLabel("What did you learn or what changed?", { exact: true })).toHaveValue(/supplier estimate/);
  await openOptions(page);
  await page.getByRole("button", { name: "Remove S1: Original quote", exact: true }).click();
  await page.getByLabel("Source name", { exact: true }).fill("Updated quote");
  await page.getByLabel("Source text", { exact: true }).fill("The build is now affordable; the current tool added a fee.");
  await page.getByRole("button", { name: "Save source", exact: true }).click();
  // Exploratory priorities cannot rewrite the saved revision brief.
  await lab.getByLabel("Affordability priority", { exact: true }).fill("0");
  await configure({ mode: "revised" });
  await form.getByRole("button", { name: "Reassess saved comparison", exact: true }).click();
  const record = page.getByRole("region", { name: /^Decision revision changes(?:, .+)?$/ }).last();
  await expect(record.getByText("Build in-house", { exact: true })).toBeVisible();
  await expect(page.getByText("Answer ready", { exact: true })).toHaveCount(2);
  await expect(page.getByRole("region", { name: /^Decision Lab(?:, .+)?$/ }).last().getByLabel("Affordability priority", { exact: true })).toHaveValue("7");
  await expect(lab.getByRole("status", { name: "Decision outcome" })).toContainText("Keep current tool leads");
  await expect(page.locator("#answer-1 .source-record").filter({ hasText: "Original quote" })).toHaveCount(1);
  await expect(page.locator("#answer-3 .source-record").filter({ hasText: "Updated quote" })).toHaveCount(1);
  await record.getByText("Inspect rating and reason changes", { exact: false }).click();
  await expect(record.getByText("Previous: 5/5", { exact: true }).first()).toBeVisible();
  await expect(record.getByText("Reassessed: 1/5", { exact: true }).first()).toBeVisible();
  await record.getByText("Exact revision inputs and previous record", { exact: true }).click();
  await expect(record.getByText(/A supplier estimate shows/)).toBeVisible();
  // Successful submission clears only this form's draft.
  await form.getByRole("button", { name: "Reassess with new evidence", exact: true }).click();
  await expect(form.getByLabel("What did you learn or what changed?", { exact: true })).toHaveValue("");
  await form.getByRole("button", { name: "Close reassessment", exact: true }).click();
  const nextForm = page.getByRole("region", { name: /^Reassess this decision(?:, .+)?$/ }).last();
  await nextForm.getByRole("button", { name: "Reassess with new evidence", exact: true }).click();
  await nextForm.getByLabel("What did you learn or what changed?", { exact: true }).fill("The supplier confirmed the estimate in writing; delivery time remains unknown.");
  await nextForm.getByRole("button", { name: "Reassess saved comparison", exact: true }).click();
  await expect(page.getByText("Answer ready", { exact: true })).toHaveCount(3);
  const latest = page.getByRole("region", { name: /^Decision revision changes(?:, .+)?$/ }).last();
  await latest.getByText("Exact revision inputs and previous record", { exact: true }).click();
  await expect(latest.getByText(/A supplier estimate shows/)).toBeVisible();
  await expect(latest.getByText(/The supplier confirmed/)).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export conversation" }).click();
  let text = "";
  for await (const chunk of await (await download).createReadStream()) text += chunk;
  expect(text).toContain("Decision revision: exact baseline and user reports");
  expect(text).toContain("Calculated revision changes");
  expect(text).toContain('"minimum": 4');
  expect(text).toContain("supplier confirmed");
  await page.reload();
  await expect(page.getByRole("region", { name: /^Decision revision changes(?:, .+)?$/ })).toHaveCount(2);
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await latest.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-revision-desktop.png" });
  await page.getByRole("button", { name: "Switch to dark theme", exact: true }).click();
  await latest.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-revision-dark.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.locator(".sidebar").evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(0);
  await latest.getByRole("heading", { name: "What changed after reassessment?", exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-revision-phone.png" });
  expect(errors).toEqual([]);
  expect(failures).toEqual([]);
});

test("reassessment start failures preserve drafts, retry works, partial councils stay unresolved", async ({ page }) => {
  await setup(page);
  await page.getByLabel("Required minimum for criterion 1", { exact: true }).selectOption("4");
  await run(page);
  const form = page.getByRole("region", { name: /^Reassess this decision(?:, .+)?$/ }).first();
  await form.getByRole("button", { name: "Reassess with new evidence", exact: true }).click();
  await form.getByLabel("What did you learn or what changed?", { exact: true }).fill("New price estimate; keep remaining uncertainty explicit.");
  let reject = true;
  await page.route("**/api/conversations/*/message/stream", async route => {
    if (reject) await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ detail: "Local inference unavailable. Retry." }) });
    else await route.fallback();
  });
  await form.getByRole("button", { name: "Reassess saved comparison", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Local inference unavailable");
  await expect(form.getByLabel("What did you learn or what changed?", { exact: true })).toHaveValue(/New price estimate/);
  reject = false;
  await configure({ mode: "partial" });
  await form.getByRole("button", { name: "Reassess saved comparison", exact: true }).click();
  await expect(page.getByText("Answer ready", { exact: true })).toHaveCount(2);
  const record = page.getByRole("region", { name: /^Decision revision changes(?:, .+)?$/ }).last();
  await expect(record.getByText("Requirement unresolved", { exact: true })).toBeVisible();
  await record.getByText("Inspect rating and reason changes", { exact: false }).click();
  await expect(record.getByText("Reassessed: No assessment", { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(record.getByText("Requirement unresolved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator(".expert-card").first().getByText("Personality & model", { exact: true }).click();
  await page.getByLabel("Analyst temperature", { exact: true }).fill("0.7");
  await form.getByRole("button", { name: "Reassess with new evidence", exact: true }).click();
  await form.getByLabel("What did you learn or what changed?", { exact: true }).fill("The price is confirmed but flexibility remains unknown.");
  await configure({ mode: "unknown" });
  await form.getByRole("button", { name: "Reassess saved comparison", exact: true }).click();
  await expect(page.getByText("Answer ready", { exact: true })).toHaveCount(3);
  await expect(record.getByText(/Model or generation settings changed for Analyst/)).toBeVisible();
  await record.getByText("Inspect rating and reason changes", { exact: false }).click();
  await expect(record.getByText("Reassessed: Unknown", { exact: true }).first()).toBeVisible();
  await record.getByText("Exact revision inputs and previous record", { exact: true }).click();
  const raw = record.locator(".revision-provenance details");
  await raw.getByText("Previous ratings, synthesis, sources, and settings", { exact: true }).click();
  await expect(raw.locator("pre")).toContainText('"temperature": 0.3');
});

test("failed and stopped reassessments preserve context, expose incompleteness and allow retry from original", async ({ page }) => {
  await setup(page);
  await run(page);
  const form = page.getByRole("region", { name: /^Reassess this decision(?:, .+)?$/ }).first();
  await form.getByRole("button", { name: "Reassess with new evidence", exact: true }).click();
  await form.getByLabel("What did you learn or what changed?", { exact: true }).fill("New observations from a small pilot, not independently verified.");
  await configure({ mode: "moderator" });
  await form.getByRole("button", { name: "Reassess saved comparison", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("moderator could not complete");
  await expect(page.getByText(/Reassessment is incomplete/)).toBeVisible();
  await expect(page.getByRole("region", { name: /^Reassess this decision(?:, .+)?$/ })).toHaveCount(1);
  await configure({ mode: "normal", slow: true });
  await form.getByRole("button", { name: "Reassess saved comparison", exact: true }).click();
  await page.getByRole("button", { name: "Stop council", exact: true }).click();
  await expect(page.getByText("Stopped", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Reassessment is incomplete/)).toHaveCount(2);
  await expect(form.getByLabel("What did you learn or what changed?", { exact: true })).toHaveValue(/New observations/);
  await configure({ mode: "revised", slow: false });
  await form.getByRole("button", { name: "Reassess saved comparison", exact: true }).click();
  await expect(page.getByText("Answer ready", { exact: true })).toHaveCount(2);
});
