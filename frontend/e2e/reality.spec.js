import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import process from "node:process";

const root = fileURLToPath(new URL("../../", import.meta.url));
let server;
const configure = (state) =>
  fetch("http://127.0.0.1:8012/qa/state", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state),
  });
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  server = spawn(`${root}.venv/bin/python`, ["tests/serve_reality_e2e.py"], {
    cwd: root,
    stdio: "pipe",
  });
  server.stderr.on("data", (data) => process.stderr.write(data));
  await expect
    .poll(async () => {
      try {
        return (await fetch("http://127.0.0.1:8012/")).status;
      } catch {
        return 0;
      }
    })
    .toBe(200);
});
test.afterAll(() => server?.kill());
test.beforeEach(async ({ page }) => {
  await configure({ fail: false, slow: false, offline: false });
  await page.route("http://localhost:8001/**", (route) =>
    route.continue({
      url: route
        .request()
        .url()
        .replace("http://localhost:8001", "http://127.0.0.1:8012"),
    }),
  );
  await page.goto("/");
  await page
    .getByRole("textbox", { name: "Ask the council a question" })
    .fill("Should we roll out the new onboarding?");
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(
    page.getByRole("heading", { name: "Pilot recommendation" }),
  ).toBeVisible();
});
async function plan(page) {
  await page.getByRole("button", { name: "Plan a reality check" }).click();
  await page
    .getByLabel("What will you test?")
    .fill("Pilot onboarding with 20 customers for a week.");
  await page
    .getByLabel("What result would count as success?")
    .fill("At least 12 of 20 complete without help; no critical errors.");
  await page
    .getByRole("button", { name: "Save test plan", exact: true })
    .click();
  await expect(
    page.getByText("Awaiting observations", { exact: true }),
  ).toBeVisible();
}
async function observe(page) {
  await page
    .getByLabel("What actually happened?")
    .fill(
      "5 of 20 completed without help. No critical errors. Sample was not randomized.",
    );
  await page
    .getByRole("button", { name: "Save observations", exact: true })
    .click();
  await expect(
    page.getByText("Ready for council review", { exact: true }),
  ).toBeVisible();
}

test("real API journey: save, reload, revise from evidence, inspect experts, export and iterate", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await plan(page);
  await expect(
    page.getByRole("button", { name: "Reconvene council" }),
  ).toBeDisabled();
  await observe(page);
  await page.reload();
  await expect(page.getByLabel("What actually happened?")).toHaveValue(
    /5 of 20/,
  );
  await page.getByRole("button", { name: "Reconvene council" }).click();
  const review = page.getByRole("region", {
    name: "Council reality review",
    exact: true,
  });
  await expect(
    review.getByRole("heading", { name: "Updated recommendation" }),
  ).toBeVisible();
  await expect(
    review.getByText("Pause the rollout and repair onboarding.", {
      exact: true,
    }),
  ).toBeVisible();
  await review.getByText("Exact test record reviewed", { exact: true }).click();
  await expect(
    review.locator("dd").filter({ hasText: "5 of 20" }),
  ).toBeVisible();
  await review.getByRole("tab", { name: "Evidence assessments" }).click();
  await expect(
    review.getByRole("heading", { name: "Analyst assessment" }),
  ).toBeVisible();
  await review.getByRole("tab", { name: "Peer review" }).click();
  await expect(
    review.getByText(/comparative opinions, not verified accuracy/),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Pilot recommendation" }),
  ).toBeVisible();
  const original = page.locator("#answer-1");
  await original
    .getByLabel("What actually happened?")
    .fill("14 of 20 completed after a correction.");
  await expect(
    original.getByRole("button", { name: "Review again" }),
  ).toBeDisabled();
  await original
    .getByRole("button", { name: "Save observations", exact: true })
    .click();
  await expect(
    original.getByText(
      "Saved observations have changed since the last review.",
    ),
  ).toBeVisible();
  await page.reload();
  const reloadedReview = page.getByRole("region", {
    name: "Council reality review",
    exact: true,
  });
  await reloadedReview
    .getByText("Exact test record reviewed", { exact: true })
    .click();
  await expect(
    reloadedReview.locator("dd").filter({ hasText: "5 of 20" }),
  ).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export conversation" }).click();
  const file = await download;
  const stream = await file.createReadStream();
  let exported = "";
  for await (const chunk of stream) exported += chunk;
  expect(exported).toContain("Reality review");
  expect(exported).toContain("5 of 20");
  expect(exported).toContain("14 of 20");
  expect(errors).toEqual([]);
});

test("draft recovery, offline recording, failed moderator and retry", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Plan a reality check" }).click();
  await page.getByLabel("What will you test?").fill("Unsaved pilot plan");
  await page.reload();
  await expect(page.getByLabel("What will you test?")).toHaveValue(
    "Unsaved pilot plan",
  );
  await page
    .getByLabel("What result would count as success?")
    .fill("12 of 20 complete");
  await page
    .getByRole("button", { name: "Save test plan", exact: true })
    .click();
  await page
    .getByLabel("What actually happened?")
    .fill("5 of 20 completed, unsaved draft");
  await page.reload();
  await expect(page.getByLabel("What actually happened?")).toHaveValue(
    "5 of 20 completed, unsaved draft",
  );
  await expect(
    page.getByRole("button", { name: "Reconvene council" }),
  ).toBeDisabled();
  await configure({ offline: true });
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Reconvene council" }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Save observations", exact: true })
    .click();
  await expect(
    page.getByText("Observations saved. Reconvene when you’re ready."),
  ).toBeVisible();
  await configure({ offline: false, fail: true });
  await page.reload();
  await page.getByRole("button", { name: "Reconvene council" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "moderator could not review",
  );
  await expect(
    page.getByText("Reviewed by council", { exact: true }),
  ).toHaveCount(0);
  await expect(page.getByLabel("What actually happened?")).toHaveValue(
    /5 of 20/,
  );
  await configure({ fail: false });
  await page
    .locator("#answer-1")
    .getByRole("button", { name: "Reconvene council" })
    .click();
  await expect(
    page.getByText("Reviewed by council", { exact: true }),
  ).toBeVisible();
});

test("phone layout, keyboard use and stopping a review preserve saved results", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await plan(page);
  await observe(page);
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await configure({ slow: true });
  const reconvene = page.getByRole("button", { name: "Reconvene council" });
  await reconvene.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "Stop council" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Stop council" }).click();
  await expect(page.getByText("Stopped", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Reviewed by council", { exact: true }),
  ).toHaveCount(0);
  await expect(page.getByLabel("What actually happened?")).toHaveValue(
    /5 of 20/,
  );
  await expect(reconvene).toBeEnabled();
  await page.reload();
  await expect(page.getByText("Stopped", { exact: true })).toBeVisible();
});

test("failed saves keep drafts and permit retry without duplicate test plans", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Plan a reality check" }).click();
  await page.getByLabel("What will you test?").fill("Retry-safe pilot");
  await page
    .getByLabel("What result would count as success?")
    .fill("12 of 20 complete");
  await page.route(
    "**/experiments",
    (route) =>
      route.fulfill({
        status: 503,
        json: { detail: "Storage temporarily unavailable" },
      }),
    { times: 1 },
  );
  await page
    .getByRole("button", { name: "Save test plan", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Storage temporarily unavailable",
  );
  await expect(page.getByLabel("What will you test?")).toHaveValue(
    "Retry-safe pilot",
  );
  await page
    .getByRole("button", { name: "Save test plan", exact: true })
    .click();
  await expect(
    page.getByText("Awaiting observations", { exact: true }),
  ).toHaveCount(1);
  await page.getByLabel("What actually happened?").fill("5 of 20 completed.");
  await page.route(
    "**/experiments/*",
    (route) =>
      route.fulfill({
        status: 503,
        json: { detail: "Could not save observations" },
      }),
    { times: 1 },
  );
  await page
    .getByRole("button", { name: "Save observations", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Could not save observations",
  );
  await expect(page.getByLabel("What actually happened?")).toHaveValue(
    "5 of 20 completed.",
  );
  await expect(
    page.getByRole("button", { name: "Reconvene council" }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Save observations", exact: true })
    .click();
  await expect(
    page.getByText("Ready for council review", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("What actually happened?")).toHaveValue(
    "5 of 20 completed.",
  );
  await expect(page.locator(".reality-experiment")).toHaveCount(1);
});
