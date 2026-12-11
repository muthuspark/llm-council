import { openOptions } from "./options";
import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import process from "node:process";
const root = fileURLToPath(new URL("../../", import.meta.url));
let server;
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  server = spawn(`${root}.venv/bin/python`, ["tests/serve_paths_e2e.py"], {
    cwd: root,
    stdio: "pipe",
  });
  server.stderr.on("data", (data) => process.stderr.write(data));
  await expect
    .poll(async () => {
      try {
        return (await fetch("http://127.0.0.1:8018/")).status;
      } catch {
        return 0;
      }
    })
    .toBe(200);
});
test.afterAll(() => server?.kill());
test.beforeEach(async ({ page }) => {
  await page.route("http://localhost:8001/**", (route) =>
    route.continue({
      url: route
        .request()
        .url()
        .replace("http://localhost:8001", "http://127.0.0.1:8018"),
    }),
  );
  await page.goto("/");
  await ask(page, "Should we roll out onboarding?");
});
async function ask(page, question) {
  const count = await page.locator(".user-question").count();
  await page
    .getByRole("textbox", {
      name: /Ask the council a question|Ask a follow-up question/,
    })
    .fill(question);
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(page.locator(".final-answer")).toHaveCount(count + 1);
  await expect(page.locator(".final-answer").last()).toContainText(
    "Pilot recommendation",
  );
  await expect(
    page
      .getByRole("button", { name: "Explore an alternative from this answer" })
      .last(),
  ).toBeEnabled();
}
async function createPath(page) {
  await page
    .getByRole("button", { name: "Explore an alternative from this answer" })
    .first()
    .click();
  await page.getByLabel("Path name", { exact: true }).fill("Stay small");
  await page
    .getByRole("button", { name: "Create alternative path", exact: true })
    .click();
  await expect(page.locator(".path-origin")).toContainText("Branched from");
}
async function panel(page) {
  await openOptions(page);
  const section = page.getByRole("region", {
    name: /^Alternative paths(?:, .+)?$/,
  });
  const details = section.locator(":scope > details");
  if (!(await details.evaluate((e) => e.open)))
    await details.locator(":scope > summary").click();
  return section;
}
test("fork earlier answer, explore independently, reconcile all stages, preserve comparison after deletion and export", async ({
  page,
}) => {
  const errors = [],
    failed = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("response", (r) => {
    if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`);
  });
  const originalId = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("council.selected")),
  );
  await ask(page, "A later turn that must stay out of the fork");
  await createPath(page);
  const branchId = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("council.selected")),
  );
  expect(branchId).not.toBe(originalId);
  await expect(page.locator(".user-question")).toHaveCount(1);
  await page.reload();
  await expect(page.locator(".path-origin")).toBeVisible();
  await ask(
    page,
    "Assume no growth and a two-person team. What should change?",
  );
  await page.getByRole("button", { name: "Return to origin" }).click();
  await expect(page.locator(".path-origin")).toHaveCount(0);
  await expect(page.locator(".user-question")).toHaveCount(2);
  await expect(page.locator(".evidence-brief")).toHaveCount(1);
  const paths = await panel(page);
  await paths.getByRole("checkbox").nth(0).check();
  await paths.getByRole("checkbox").nth(1).check();
  await paths.getByRole("button", { name: "Compare selected paths" }).click();
  await expect(
    page.getByRole("heading", { name: "Paths reconciled" }),
  ).toBeVisible();
  const result = page.locator(".council-result").last();
  await result.getByRole("tab", { name: "Perspectives" }).click();
  await expect(result.locator(".individual-answer")).toContainText(
    "small-team path",
  );
  await result.getByRole("tab", { name: "How they compared" }).click();
  await expect(result).toContainText("Compare assumptions, not votes");
  await page.getByText("Conclusions compared (2)", { exact: true }).click();
  await page
    .locator(".path-snapshots > details")
    .nth(1)
    .locator(":scope > summary")
    .click();
  await expect(page.locator(".path-snapshots")).toContainText(
    "Assume no growth",
  );
  const prompts = await (
    await fetch("http://127.0.0.1:8018/qa/prompts")
  ).json();
  expect(
    prompts.filter((p) => p.includes("ALTERNATIVE PATH REVIEW")).length,
  ).toBeGreaterThanOrEqual(9);
  expect(
    (
      await fetch(`http://127.0.0.1:8018/api/conversations/${branchId}`, {
        method: "DELETE",
      })
    ).ok,
  ).toBe(true);
  await page.reload();
  await page.getByText("Conclusions compared (2)", { exact: true }).click();
  await expect(page.locator(".path-snapshots")).toContainText("Stay small");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export conversation" }).click();
  let text = "";
  for await (const chunk of await (await download).createReadStream())
    text += chunk;
  expect(text).toContain("Conclusions compared");
  expect(text).toContain("Assume no growth");
  expect(errors).toEqual([]);
  expect(failed).toEqual([]);
});

test("invalid name, failed fork retry, incomplete path, refresh failure recovery and phone layout", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "Explore an alternative from this answer" })
    .click();
  await page.getByLabel("Path name", { exact: true }).fill("   ");
  await expect(
    page.getByRole("button", { name: "Create alternative path", exact: true }),
  ).toBeDisabled();
  await page.getByLabel("Path name", { exact: true }).fill("Retry path");
  await page.route(
    "**/fork",
    (route) =>
      route.fulfill({ status: 503, json: { detail: "Storage unavailable" } }),
    { times: 1 },
  );
  await page
    .getByRole("button", { name: "Create alternative path", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("Storage unavailable");
  await expect(page.getByLabel("Path name", { exact: true })).toHaveValue(
    "Retry path",
  );
  await page
    .getByRole("button", { name: "Create alternative path", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".path-origin")).toBeVisible();
  await page.getByRole("button", { name: "Return to origin" }).click();
  await expect(page.locator(".evidence-brief")).toHaveCount(1);
  const paths = await panel(page);
  await expect(paths.getByRole("checkbox").nth(1)).toBeDisabled();
  await expect(
    paths.getByRole("button", { name: "Compare selected paths" }),
  ).toBeDisabled();
  await page.route(
    "**/paths",
    (route) =>
      route.fulfill({ status: 503, json: { detail: "Cannot load paths" } }),
    { times: 1 },
  );
  await paths.getByRole("button", { name: "Refresh paths" }).click();
  await expect(paths.getByRole("alert")).toContainText("Cannot load paths");
  await paths.getByRole("button", { name: "Refresh paths" }).click();
  await expect(paths.getByRole("alert")).toHaveCount(0);
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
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
  await page.locator(".messages-scroll").evaluate((el) => {
    el.scrollTop = 0;
  });
  await page.screenshot({
    path: "/tmp/council-paths-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await page.screenshot({
    path: "/tmp/council-paths-dark.png",
    fullPage: true,
  });
});

test("failed comparison keeps selections and question, then retries successfully", async ({
  page,
}) => {
  await createPath(page);
  await ask(page, "Assume no growth. Reconsider the pilot.");
  await page.getByRole("button", { name: "Return to origin" }).click();
  const paths = await panel(page);
  await paths.getByRole("checkbox").nth(0).check();
  await paths.getByRole("checkbox").nth(1).check();
  await paths
    .getByLabel("Question for the reconvened council")
    .fill("What assumption changes the choice?");
  await page.route(
    "**/message/stream",
    (route) =>
      route.fulfill({
        status: 503,
        json: { detail: "Local model temporarily unavailable" },
      }),
    { times: 1 },
  );
  await paths.getByRole("button", { name: "Compare selected paths" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Local model temporarily unavailable",
  );
  await expect(paths.getByRole("checkbox").nth(0)).toBeChecked();
  await expect(paths.getByRole("checkbox").nth(1)).toBeChecked();
  await expect(
    paths.getByLabel("Question for the reconvened council"),
  ).toHaveValue("What assumption changes the choice?");
  await paths.getByRole("button", { name: "Compare selected paths" }).click();
  await expect(
    page.getByRole("heading", { name: "Paths reconciled" }),
  ).toBeVisible();
  await expect(page.locator(".evidence-brief")).toHaveCount(1);
});
