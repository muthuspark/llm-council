import { openOptions } from "./options";
import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import process from "node:process";
const root = fileURLToPath(new URL("../../", import.meta.url));
let server;
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  server = spawn(`${root}.venv/bin/python`, ["tests/serve_memory_e2e.py"], {
    cwd: root,
    stdio: "pipe",
  });
  server.stderr.on("data", (data) => process.stderr.write(data));
  await expect
    .poll(async () => {
      try {
        return (await fetch("http://127.0.0.1:8016/")).status;
      } catch {
        return 0;
      }
    })
    .toBe(200);
});
test.afterAll(() => server?.kill());
async function configure(state) {
  await fetch("http://127.0.0.1:8016/qa/state", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state),
  });
}
test.beforeEach(async ({ page }) => {
  await configure({ fail: false, slow: false, offline: false });
  await page.route("http://localhost:8001/**", (route) =>
    route.continue({
      url: route
        .request()
        .url()
        .replace("http://localhost:8001", "http://127.0.0.1:8016"),
    }),
  );
  await page.goto("/");
  await page
    .getByLabel("Ask the council a question", { exact: true })
    .fill("Should we roll out onboarding?");
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(
    page.getByRole("heading", { name: "Pilot recommendation" }),
  ).toBeVisible();
});
async function fillLesson(page, name = "Pilot first") {
  await page
    .getByRole("button", { name: "Remember a lesson from this answer" })
    .last()
    .click();
  await page.getByLabel("Lesson name", { exact: true }).fill(name);
  await page
    .getByLabel("When does this apply?")
    .fill("Untested onboarding with uncertain completion rates");
  await page
    .getByLabel("What should the council remember?")
    .fill(
      "Run a pilot before rollout. The earlier test reached only 5 of 20 completions; the result may not generalize.",
    );
}
async function library(page) {
  await openOptions(page);
  const panel = page.locator(".council-memory");
  if (!(await panel.evaluate((el) => el.open)))
    await panel.locator("summary").first().click();
  return panel;
}
test("learn from observations, carry into new council, inspect all stages, detach, export immutable provenance", async ({
  page,
}) => {
  const errors = [];
  const failed = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`);
  });
  await page.getByRole("button", { name: "Plan a reality check" }).click();
  await page
    .getByLabel("What will you test?")
    .fill("20 customers try onboarding");
  await page
    .getByLabel("What result would count as success?")
    .fill("12 of 20 complete");
  await page
    .getByRole("button", { name: "Save test plan", exact: true })
    .click();
  await page.getByLabel("What actually happened?").fill("5 of 20 completed");
  await page
    .getByRole("button", { name: "Save observations", exact: true })
    .click();
  await page.getByRole("button", { name: "Reconvene council" }).click();
  await expect(
    page.getByRole("heading", { name: "Updated recommendation" }),
  ).toBeVisible();
  await fillLesson(page);
  await page.getByRole("button", { name: "Save lesson", exact: true }).click();
  await expect(page.getByText(/Lesson saved to Council Memory/)).toBeVisible();
  await page.getByRole("button", { name: "New conversation" }).click();
  let panel = await library(page);
  await panel.getByLabel("Find a lesson").fill("no match xyz");
  await expect(
    panel.getByText("No other lessons match. Selected lessons appear above."),
  ).toBeVisible();
  await panel.getByLabel("Find a lesson").fill("pilot");
  await panel
    .getByRole("button", { name: "Use lesson: Pilot first", exact: true })
    .click();
  panel = await library(page);
  await expect(panel.locator("summary").first()).toContainText(
    "1 lesson selected",
  );
  await panel.getByText("Pilot first", { exact: true }).click();
  await panel.getByText(/Original record:/).click();
  await expect(
    panel.locator("dd").filter({ hasText: "5 of 20 completed" }),
  ).toBeVisible();
  await page.reload();
  panel = await library(page);
  await expect(panel.locator("summary").first()).toContainText(
    "1 lesson selected",
  );
  await page
    .getByLabel("Ask the council a question", { exact: true })
    .fill("Should a different onboarding flow go live?");
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(page.locator(".final-answer")).toContainText(
    "Lesson considered: Pilot first",
  );
  const result = page.locator("#answer-1");
  await result.getByRole("tab", { name: "Perspectives" }).click();
  await expect(result.locator(".individual-answer")).toContainText(
    "Lesson considered",
  );
  await result.getByRole("tab", { name: "How they compared" }).click();
  await expect(
    result.getByText(/comparative opinions, not verified accuracy/),
  ).toBeVisible();
  await result
    .getByText("Lessons used for this answer (1)", { exact: true })
    .click();
  await expect(result.locator(".memory-record > summary")).toHaveText(
    "Pilot first",
  );
  panel = await library(page);
  await panel.getByRole("button", { name: "Stop using Pilot first" }).click();
  await expect(panel.locator("summary").first()).toContainText(
    "Bring past learning",
  );
  await panel
    .getByRole("button", { name: "Forget Pilot first", exact: true })
    .click();
  await panel
    .getByRole("button", { name: "Remove from library", exact: true })
    .click();
  await page.reload();
  await page
    .getByText("Lessons used for this answer (1)", { exact: true })
    .click();
  await expect(
    page.locator(".memory-snapshot .memory-record > summary"),
  ).toHaveText("Pilot first");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export conversation" }).click();
  let exported = "";
  for await (const chunk of await (await download).createReadStream())
    exported += chunk;
  expect(exported).toContain("Pilot first");
  expect(exported).toContain("5 of 20 completed");
  const prompts = await (
    await fetch("http://127.0.0.1:8016/qa/prompts")
  ).json();
  expect(
    prompts.filter((p) => p.includes("COUNCIL MEMORY")).length,
  ).toBeGreaterThanOrEqual(9);
  expect(errors).toEqual([]);
  expect(failed).toEqual([]);
});

test("invalid input, failed save retry, draft reload, offline saving and responsive keyboard workflow", async ({
  page,
}) => {
  await fillLesson(page, "Retry lesson");
  await page.getByLabel("Lesson name", { exact: true }).fill("   ");
  await expect(
    page.getByRole("button", { name: "Save lesson", exact: true }),
  ).toBeDisabled();
  await page.getByLabel("Lesson name", { exact: true }).fill("Retry lesson");
  await page.reload();
  await expect(page.getByLabel("Lesson name", { exact: true })).toHaveValue(
    "Retry lesson",
  );
  await page.route(
    "**/api/memories",
    (route) =>
      route.fulfill({ status: 503, json: { detail: "Storage unavailable" } }),
    { times: 1 },
  );
  await page.getByRole("button", { name: "Save lesson", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Storage unavailable");
  await expect(page.getByLabel("Lesson name", { exact: true })).toHaveValue(
    "Retry lesson",
  );
  await configure({ offline: true });
  await page.reload();
  await page.getByRole("button", { name: "Save lesson", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Lesson saved to Council Memory/)).toBeVisible();
  const panel = await library(page);
  await page.route(
    "**/memories/*",
    (route) =>
      route.fulfill({
        status: 503,
        json: { detail: "Selection could not be saved" },
      }),
    { times: 1 },
  );
  await panel
    .getByRole("button", { name: "Use lesson: Retry lesson", exact: true })
    .click();
  await expect(panel.getByRole("alert")).toContainText(
    "Selection could not be saved",
  );
  await expect(panel.locator(":scope > summary")).toContainText(
    "Bring past learning",
  );
  await panel
    .getByRole("button", { name: "Use lesson: Retry lesson", exact: true })
    .click();
  await expect(panel.locator(":scope > summary")).toContainText(
    "1 lesson selected",
  );
  await library(page);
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
  await page.screenshot({
    path: "/tmp/council-memory-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.screenshot({
    path: "/tmp/council-memory-desktop.png",
    fullPage: true,
  });
});
