import { openOptions } from "./options";
import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import process from "node:process";
const root = fileURLToPath(new URL("../../", import.meta.url));
let server;
const base = "http://127.0.0.1:8026";
const configure = (state) =>
  fetch(`${base}/qa/state`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state),
  });
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  server = spawn(
    `${root}.venv/bin/python`,
    ["tests/serve_decision_e2e.py", "8026"],
    { cwd: root, stdio: "pipe" },
  );
  server.stderr.on("data", (data) => process.stderr.write(data));
  await expect
    .poll(async () => {
      try {
        return (await fetch(`${base}/`)).status;
      } catch {
        return 0;
      }
    })
    .toBe(200);
});
test.afterAll(() => server?.kill());
test.beforeEach(async ({ page }) => {
  await configure({ mode: "normal", offline: false, slow: false });
  await page.route("http://localhost:8001/**", (route) =>
    route.continue({
      url: route.request().url().replace("http://localhost:8001", base),
    }),
  );
  await page.goto("/");
});
async function comparison(page, minimum = false) {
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
  if (minimum)
    await page
      .getByLabel("Required minimum for criterion 1", { exact: true })
      .selectOption("4");
  await page
    .getByLabel("Ask the council a question", { exact: true })
    .fill(
      "The current tool is free and rigid. Building is expensive but flexible. Compare their trade-offs.",
    );
  await page.getByRole("button", { name: "Send question to council" }).click();
  const triage = page
    .getByRole("region", { name: /^Evidence Triage(?:, .+)?$/ })
    .first();
  await triage
    .getByRole("button", {
      name: "Find the assumptions that could change this decision",
    })
    .click();
  return triage;
}
async function chooseCost(triage) {
  await triage
    .getByRole("button", { name: /^Keep current tool · Affordability/ })
    .click();
}

test("complete evidence loop: shared-error discovery, combined hypotheses, saved test, observations, independent review and reassessment", async ({
  page,
}) => {
  const errors = [],
    consoleErrors = [],
    failures = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 400) failures.push(res.url());
  });
  const triage = await comparison(page);
  const lab = page
    .getByRole("region", { name: /^Decision Lab(?:, .+)?$/ })
    .first();
  await lab.getByLabel("Affordability priority").fill("0");
  await lab.getByLabel("Assessment view").selectOption("skeptic");
  await expect(
    lab.getByRole("status", { name: "Decision outcome" }),
  ).toContainText("Build in-house leads");
  await expect(triage.getByLabel("Hypothetical outcome")).toHaveText(
    "Keep current tool leads.",
  );
  let calls = 0;
  page.on("request", (req) => {
    if (req.url().includes("/message")) calls++;
  });
  await chooseCost(triage);
  await triage
    .getByText("Inspect saved expert reasons", { exact: true })
    .click();
  await expect(triage.getByText("Analyst: 5/5", { exact: true })).toBeVisible();
  await triage.getByRole("button", { name: /^If 0\/5/ }).click();
  await expect(triage.getByLabel("Hypothetical outcome")).toHaveText(
    "Build in-house leads.",
  );
  await triage
    .getByRole("button", { name: /^Build in-house · Affordability/ })
    .click();
  await triage.getByLabel("Assumed fit", { exact: true }).selectOption("5");
  await expect(
    triage.getByRole("heading", {
      name: "Combined hypothetical scenario (2 assumptions)",
    }),
  ).toBeVisible();
  expect(calls).toBe(0);
  const downloadEvent = page.waitForEvent("download");
  await triage
    .getByRole("button", { name: "Export hypothetical scenario" })
    .click();
  const stream = await (await downloadEvent).createReadStream();
  let text = "";
  for await (const chunk of stream) text += chunk;
  const record = JSON.parse(text);
  expect(record.assumptions).toHaveLength(2);
  expect(record.original.leaders).toEqual(["Keep current tool"]);
  expect(record.hypothetical.leaders).toEqual(["Build in-house"]);
  expect(record.assessments[0].ratings.o1_c1.score).toBe(5);
  expect(record.brief.criteria[0].weight).toBe(7);
  await page.reload();
  await expect(
    triage.getByRole("heading", {
      name: "Combined hypothetical scenario (2 assumptions)",
    }),
  ).toBeVisible();
  await chooseCost(triage);
  await triage.getByRole("button", { name: "Plan evidence check" }).click();
  await triage
    .getByLabel("What will you observe?")
    .fill("Measure the quoted price for the current tool for our actual team.");
  await triage
    .getByLabel("What observable result would support this score?")
    .fill("The written monthly price exceeds our fixed budget of 100 dollars.");
  await triage.getByRole("button", { name: "Save evidence check" }).click();
  await expect(
    triage.getByRole("status").filter({ hasText: "Evidence check saved" }),
  ).toBeVisible();
  const check = page
    .getByRole("article", {
      name: /^Reality check: Evidence Triage hypothesis/,
    })
    .first();
  await expect(check).toContainText("Affordability = 0/5");
  await expect(check).not.toContainText("Affordability = 5/5");
  await expect(check.locator("h4")).not.toContainText("leads");
  await check
    .getByLabel("What actually happened?")
    .fill(
      "The vendor quote is 250 dollars per month for our team, exceeding the stated 100 dollar budget.",
    );
  await check.getByRole("button", { name: "Save observations" }).click();
  await check.getByRole("button", { name: "Reconvene council" }).click();
  const review = page.getByRole("region", {
    name: /^Council reality review, answer \d+$/,
  });
  await expect(
    review.getByText("Criterion met", { exact: false }),
  ).toBeVisible();
  await review.getByRole("tab", { name: /^Evidence assessments/ }).click();
  await expect(review.locator(".individual-answer")).toBeVisible();
  await review.getByRole("tab", { name: /^How they compared/ }).click();
  await expect(
    review.getByText("Both assessments expose the trade-offs.", {
      exact: false,
    }),
  ).toBeVisible();
  const revision = page
    .getByRole("region", { name: /^Reassess this decision(?:, .+)?$/ })
    .first();
  await revision
    .getByRole("button", { name: "Reassess with new evidence" })
    .click();
  await revision
    .getByLabel("What did you learn or what changed?")
    .fill(
      "The vendor quote is 250 dollars per month, exceeding our budget. Reassess affordability using this new report.",
    );
  await configure({ mode: "revised" });
  await revision
    .getByRole("button", { name: "Reassess saved comparison" })
    .click();
  await expect(
    page
      .getByRole("region", { name: /^Decision Lab(?:, .+)?$/ })
      .last()
      .getByRole("status", { name: "Decision outcome" }),
  ).toContainText("Build in-house leads");
  await page.reload();
  await expect(check).toContainText("250 dollars");
  await expect(triage.getByLabel("Hypothetical outcome")).toHaveText(
    "Build in-house leads.",
  );
  expect(errors).toEqual([]);
  expect(consoleErrors).toEqual([]);
  expect(failures).toEqual([]);
});

test("test-plan drafts survive HTTP failure and reload; unknowns, reset, offline use and responsive themes", async ({
  page,
}) => {
  const triage = await comparison(page, true);
  await chooseCost(triage);
  await triage.getByLabel("Assumed fit", { exact: true }).selectOption("0");
  await triage.getByRole("button", { name: "Plan evidence check" }).click();
  await triage.getByLabel("What will you observe?").fill("   ");
  await expect(
    triage.getByRole("button", { name: "Save evidence check" }),
  ).toBeDisabled();
  await triage
    .getByLabel("What will you observe?")
    .fill("Check the complete quote for our team and usage.");
  await triage
    .getByLabel("What observable result would support this score?")
    .fill("The quote exceeds the existing approved budget.");
  await triage.getByLabel("Assumed fit", { exact: true }).selectOption("1");
  await triage.getByRole("button", { name: "Plan evidence check" }).click();
  await expect(triage.getByLabel("What will you observe?")).toHaveValue("");
  await triage.getByLabel("What will you observe?").fill("Draft for a different target score.");
  await triage.getByLabel("Assumed fit", { exact: true }).selectOption("0");
  await expect(triage.getByLabel("What will you observe?")).toHaveValue("Check the complete quote for our team and usage.");
  await page.reload();
  await chooseCost(triage);
  await expect(triage.getByLabel("What will you observe?")).toHaveValue(
    "Check the complete quote for our team and usage.",
  );
  await page.route("**/api/conversations/*/experiments", (route) =>
    route.fulfill({ status: 503, json: { detail: "Temporary save failure" } }),
  );
  await triage.getByRole("button", { name: "Save evidence check" }).click();
  await expect(triage.getByRole("alert")).toHaveText("Temporary save failure");
  await expect(triage.getByLabel("What will you observe?")).toHaveValue(
    "Check the complete quote for our team and usage.",
  );
  await page.unroute("**/api/conversations/*/experiments");
  await configure({ offline: true });
  await page.reload();
  await chooseCost(triage);
  await triage.getByRole("button", { name: "Save evidence check" }).click();
  await expect(
    triage.getByRole("status").filter({ hasText: "Evidence check saved" }),
  ).toBeVisible();
  await triage
    .getByLabel("Assumed fit", { exact: true })
    .selectOption("unknown");
  await expect(triage.getByLabel("Hypothetical outcome")).toContainText(
    "unresolved",
  );
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await triage.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-triage-desktop.png" });
  await page.getByRole("button", { name: /Switch to dark theme/ }).click();
  await page.screenshot({ path: "/tmp/council-triage-dark.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      page
        .locator(".sidebar")
        .evaluate((el) => el.getBoundingClientRect().right),
    )
    .toBeLessThanOrEqual(0);
  await triage
    .getByLabel("Assumed fit", { exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/council-triage-phone.png" });
  await triage.getByRole("button", { name: "Reset assumptions" }).click();
  await expect(triage.getByLabel("Hypothetical outcome")).toHaveText(
    "Keep current tool leads.",
  );
});

test("partial councils cannot be hypothetically promoted past missing required assessments", async ({
  page,
}) => {
  await configure({ mode: "partial" });
  const triage = await comparison(page, true);
  await expect(triage.getByText(/Missing experts:/)).toBeVisible();
  await chooseCost(triage);
  await triage.getByLabel("Assumed fit", { exact: true }).selectOption("5");
  await expect(triage.getByLabel("Hypothetical outcome")).toContainText(
    "unresolved",
  );
  await expect(
    triage.getByLabel("Single-cell outcomes").getByRole("button"),
  ).toHaveCount(6);
});
