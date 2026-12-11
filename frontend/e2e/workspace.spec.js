import { openOptions } from "./options";
import { test, expect } from "@playwright/test";

const models = ["analyst", "skeptic"];
const stage1 = [
  {
    model: models[0],
    response:
      "## Analyst perspective\nStart with a focused pilot.\n\n| Option | Benefit |\n| --- | --- |\n| Pilot | Evidence |",
  },
  {
    model: models[1],
    response:
      "## Skeptic perspective\nMeasure the trade-offs before committing.",
  },
];
const stage2 = models.map((model) => ({
  model,
  ranking:
    "Response A has a practical approach. Response B adds useful caution.\n\nFINAL RANKING:\n1. Response A\n2. Response B",
  parsed_ranking: ["Response A", "Response B"],
}));
const metadata = {
  label_to_model: { "Response A": models[0], "Response B": models[1] },
  aggregate_rankings: models.map((model, index) => ({
    model,
    average_rank: index + 1,
    rankings_count: 2,
  })),
  timings: { total: 4.2 },
};

async function mockBackend(
  page,
  { fail = false, failStress = false, noReplies = false } = {},
) {
  let saved = null;
  const requests = [];
  await page.route("http://localhost:8001/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    const fulfill = (body) =>
      route.fulfill({
        json: body,
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    if (method === "OPTIONS") return route.fulfill({ status: 204 });
    if (path === "/api/commitments") return fulfill({ today: "2026-12-09", items: [] });
    if (path === "/api/config")
      return fulfill({
        models,
        council: models,
        chairman: models[0],
        local_models: ["qwen3.6:35b-a3b", "llama3.1:8b"],
        ollama: { ready: true, local_only: true, concurrency: 1 },
        experts: models.map((id, index) => ({
          id,
          name: index ? "Skeptic" : "Analyst",
          subtitle: index
            ? "Counterarguments & failure modes"
            : "Evidence & first principles",
          description: "A distinct reasoning perspective.",
          model: "qwen3.6:35b-a3b",
          system_prompt: `You are the ${id}. Think carefully from this perspective.`,
          temperature: index ? 0.55 : 0.3,
          top_p: index ? 0.85 : 0.75,
        })),
      });
    if (path === "/api/conversations" && method === "GET")
      return fulfill(
        saved ? [{ ...saved, message_count: saved.messages.length }] : [],
      );
    if (path === "/api/conversations" && method === "POST") {
      saved = {
        id: "fixture",
        title: "New conversation",
        created_at: "2026-12-08T10:00:00",
        messages: [],
      };
      return fulfill(saved);
    }
    if (path.endsWith("/message/stream")) {
      const body = request.postDataJSON();
      requests.push(body);
      if (fail || (failStress && body.challenge_of != null))
        return route.fulfill({
          status: 503,
          json: {
            detail: "Local Ollama is unavailable. Please try again.",
          },
        });
      const stage3 = {
        model: body.chairman,
        response:
          "## A considered next step\nRun a small pilot, measure the outcomes, and revisit the decision.\n\n- Define success first.\n- Compare the evidence.",
      };
      const stress = body.challenge_of != null;
      const objections = stress
        ? models.map((model) => ({
            model,
            response: `${model}: A full rollout risks downtime.`,
          }))
        : stage1;
      const replies = stress
        ? noReplies
          ? []
          : models.map((model) => ({
              model,
              response: `${model}: After hearing the council, use a reversible cutover.`,
            }))
        : stage2;
      const runMetadata = stress
        ? {
            mode: "stress_test",
            challenge_of: body.challenge_of,
            failed_reviewers: noReplies ? models : [],
          }
        : metadata;
      if (stress)
        stage3.response =
          "## Revised recommendation\nUse a gradual cutover.\n## What changed and why\nThe downtime objection changes the rollout.\n## Unresolved disagreements\nRollback complexity.\n## Next test\nRehearse with zero dropped writes.";
      saved.messages.push(
        { role: "user", content: body.content },
        {
          role: "assistant",
          stage1: objections,
          stage2: replies,
          stage3,
          metadata: runMetadata,
        },
      );
      saved.title = "A better decision";
      const events = [
        { type: "stage1_start" },
        ...models.map((model) => ({
          type: "model_complete",
          model,
          success: true,
        })),
        { type: "stage1_complete", data: objections, metadata: runMetadata },
        { type: "stage2_start" },
        { type: "stage2_complete", data: replies, metadata: runMetadata },
        { type: "stage3_start" },
        { type: "stage3_complete", data: stage3, metadata: runMetadata },
        { type: "title_complete", data: { title: saved.title } },
        { type: "complete" },
      ];
      return route.fulfill({
        contentType: "text/event-stream",
        body: events
          .map((event) => `data: ${JSON.stringify(event)}\n\n`)
          .join(""),
      });
    }
    if (method === "PATCH") {
      saved.title = request.postDataJSON().title;
      return fulfill(saved);
    }
    if (method === "DELETE") {
      saved = null;
      return fulfill({ deleted: true });
    }
    return fulfill(saved);
  });
  return requests;
}

test("complete research workflow, comparison, follow-up, export, rename, delete", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const requests = await mockBackend(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page
    .getByRole("textbox", { name: "Ask the council a question" })
    .fill("Should we run a pilot?");
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(
    page.getByRole("heading", { name: "A considered next step" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Perspectives" }).click();
  await expect(
    page.getByRole("heading", { name: "Analyst perspective" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Compare all answers" }).click();
  await expect(
    page.getByRole("heading", { name: "Skeptic perspective" }),
  ).toBeVisible();
  await expect(page.locator(".prose table")).toBeVisible();
  await page.getByRole("tab", { name: "How they compared" }).click();
  await expect(page.getByText("How the answers ranked")).toBeVisible();
  await expect(
    page.getByText("These are comparative opinions", { exact: false }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Answer", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Ask a follow-up question" })
    .fill("What should success look like?");
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(
    page.getByRole("heading", { name: "A considered next step" }),
  ).toHaveCount(2);
  expect(requests).toHaveLength(2);
  expect(requests[0].models).toEqual(models);
  expect(requests[0].expert_settings.analyst.temperature).toBe(0.3);
  expect(requests[0].expert_settings.skeptic.temperature).toBe(0.55);
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export conversation as Markdown" })
    .click();
  expect((await download).suggestedFilename()).toBe("a-better-decision.md");
  await page.getByRole("button", { name: "Conversation actions" }).click();
  await page
    .getByRole("button", { name: "Rename conversation", exact: true })
    .click();
  await page
    .getByLabel("Conversation title", { exact: true })
    .fill("Pilot research");
  await page.getByRole("button", { name: "Save title" }).click();
  await expect(
    page.getByRole("button", { name: "Pilot research", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "A considered next step" }),
  ).toHaveCount(2);
  await page.getByRole("button", { name: "Conversation actions" }).click();
  await page
    .getByRole("button", { name: "Delete conversation", exact: true })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete conversation" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});

test("phone navigation, model selection, themes, and viewport edges", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockBackend(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page
    .getByRole("button", { name: "Settings", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Your council" }),
  ).toBeVisible();
  await page.getByRole("checkbox", { name: "Include Skeptic" }).uncheck();
  await expect(
    page.getByText("Choose at least two members", { exact: false }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Close council configuration" })
    .click();
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Close navigation" }).click();
  await page.getByRole("button", { name: "How the council works" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  for (const width of [320, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
  }
});

test("local inference errors stay visible and leave the composer usable", async ({
  page,
}) => {
  await mockBackend(page, { fail: true });
  await page.goto("/");
  await page
    .getByRole("textbox", { name: "Ask the council a question" })
    .fill("A question");
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Local Ollama is unavailable",
  );
  await expect(page.locator("#composer")).toBeEnabled();
  await page.getByRole("button", { name: "Dismiss error" }).click();
  await expect(page.getByRole("alert")).not.toBeVisible();
});

test("personality and local model edits are used in generation", async ({
  page,
}) => {
  const requests = await mockBackend(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const analyst = page.locator(".expert-card").first();
  await analyst.getByText("Personality & model", { exact: true }).click();
  await page
    .getByLabel("Analyst local model", { exact: true })
    .selectOption("llama3.1:8b");
  await page
    .getByLabel("Analyst personality prompt", { exact: true })
    .fill(
      "You are a quantitative researcher. Challenge assumptions with evidence.",
    );
  await page.getByLabel("Analyst temperature", { exact: true }).fill("0.7");
  await page
    .getByRole("textbox", { name: "Ask the council a question" })
    .fill("Compare the options.");
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(
    page.getByRole("heading", { name: "A considered next step" }),
  ).toBeVisible();
  expect(requests[0].expert_settings.analyst.model).toBe("llama3.1:8b");
  expect(requests[0].expert_settings.analyst.temperature).toBe(0.7);
  expect(requests[0].expert_settings.analyst.system_prompt).toContain(
    "quantitative researcher",
  );
  await page.reload();
  await expect(page.locator(".expert-parameters").first()).toContainText(
    "llama3.1:8b",
  );
});

async function ask(page) {
  await page.goto("/");
  await page
    .locator("#composer")
    .fill("Should we migrate everything this weekend?");
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(
    page.getByRole("heading", { name: "A considered next step" }),
  ).toBeVisible();
}

test("stress test: constraint, exchange, original, reload, export and follow-up", async ({
  page,
}) => {
  const requests = await mockBackend(page);
  await ask(page);
  await page.locator("#composer").fill("Keep my unsent follow-up");
  await page.getByRole("button", { name: "Stress-test this answer" }).click();
  await page
    .getByLabel("What should the council challenge?")
    .fill("No downtime is allowed.");
  await page
    .getByRole("button", { name: "Run stress test", exact: true })
    .click();
  const result = page.getByRole("region", {
    name: /^Council stress test, answer \d+$/,
  });
  await expect(
    result.getByRole("heading", {
      name: "Revised recommendation",
      exact: true,
    }),
  ).toBeVisible();
  expect(requests[1].challenge_of).toBe(1);
  expect(requests[1].content).toBe("No downtime is allowed.");
  await expect(page.locator("#composer")).toHaveValue(
    "Keep my unsent follow-up",
  );
  await result
    .getByText("Read original recommendation", { exact: true })
    .click();
  await expect(
    result.getByRole("heading", { name: "A considered next step" }),
  ).toBeVisible();
  await result.getByRole("tab", { name: "Expert exchange" }).click();
  await expect(
    result.getByText("Initial objection", { exact: true }),
  ).toHaveCount(2);
  await expect(
    result.getByText("After hearing the council", { exact: true }),
  ).toHaveCount(2);
  await expect(
    result.getByText("analyst: After hearing the council", { exact: false }),
  ).toBeVisible();
  await page.reload();
  await expect(
    result.getByRole("tab", { name: "Revised answer" }),
  ).toBeVisible();
  await expect(
    result.getByRole("heading", { name: "Next test", exact: true }),
  ).toBeVisible();
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export conversation as Markdown" })
    .click();
  const artifact = await download;
  const text = await (
    await import("node:fs/promises")
  ).readFile(await artifact.path(), "utf8");
  expect(text).toContain("### Expert replies");
  expect(text).toContain("use a reversible cutover");
  expect(text).not.toContain("undefined");
  await page.locator("#composer").fill("How do we rehearse the cutover?");
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect.poll(() => requests.length).toBe(3);
  expect(requests[2].challenge_of).toBeUndefined();
});

test("stress test failure preserves the constraint and permits retry", async ({
  page,
}) => {
  await mockBackend(page, { failStress: true });
  await ask(page);
  await page.getByRole("button", { name: "Stress-test this answer" }).click();
  const concern = page.getByLabel("What should the council challenge?");
  await concern.fill("Only two engineers are available.");
  await page
    .getByRole("button", { name: "Run stress test", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("Ollama is unavailable");
  await expect(concern).toHaveValue("Only two engineers are available.");
  await expect(
    page.getByRole("button", { name: "Run stress test", exact: true }),
  ).toBeEnabled();
  await expect(page.locator("#composer")).toBeEnabled();
});

test("phone stress test supports an open challenge and missing replies", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const requests = await mockBackend(page, { noReplies: true });
  await ask(page);
  await page.getByRole("button", { name: "Stress-test this answer" }).click();
  await page
    .getByRole("button", { name: "Run stress test", exact: true })
    .click();
  const result = page.getByRole("region", {
    name: /^Council stress test, answer \d+$/,
  });
  await expect(
    result.getByText("could not reply", { exact: false }),
  ).toBeVisible();
  expect(requests[1].content).toContain("strongest reason");
  await result.getByRole("tab", { name: "Expert exchange" }).click();
  await expect(
    result.getByText("No reply received.", { exact: true }),
  ).toHaveCount(2);
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
  }
});

test("browser storage failure retains edits and retries persistence without interrupting the workspace", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await mockBackend(page);
  await page.addInitScript(() => {
    window.failBrowserStorage = true;
    const write = Storage.prototype.setItem;
    const remove = Storage.prototype.removeItem;
    Storage.prototype.setItem = function (key, value) {
      if (window.failBrowserStorage) throw new DOMException("Storage full", "QuotaExceededError");
      return write.call(this, key, value);
    };
    Storage.prototype.removeItem = function (key) {
      if (window.failBrowserStorage) throw new DOMException("Storage blocked", "SecurityError");
      return remove.call(this, key);
    };
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const notice = page.locator(".storage-notice");
  await expect(notice).toContainText("Browser storage is unavailable");
  await page.locator("#composer").fill("Keep this unsent question");
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await page.getByRole("button", { name: "Retry browser storage" }).click();
  await expect(notice).toBeVisible();
  await page.evaluate(() => { window.failBrowserStorage = false; });
  await page.getByRole("button", { name: "Retry browser storage" }).click();
  await expect(notice).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("council.draft")))).toBe("Keep this unsent question");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("council.theme")))).toBe("dark");
  // Server-backed work remains usable even if browser persistence fails again.
  await page.evaluate(() => { window.failBrowserStorage = true; });
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect(page.getByRole("heading", { name: "A considered next step" })).toBeVisible();
  await page.getByRole("button", { name: "New conversation", exact: false }).click();
  await expect(page.locator(".welcome")).toBeVisible();
  expect(errors).toEqual([]);
});

test("blocked storage reads and writes still allow startup and evidence drafting", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await mockBackend(page);
  await page.addInitScript(() => {
    for (const method of ["getItem", "setItem", "removeItem"]) {
      Storage.prototype[method] = () => { throw new DOMException("Storage blocked", "SecurityError"); };
    }
  });
  await page.goto("/");
  await expect(page.locator(".welcome")).toBeVisible();
  await expect(page.locator("#composer")).toBeEnabled();
  await expect(page.locator(".storage-notice")).toBeVisible();
  await openOptions(page);
  await page.getByText("Evidence brief", { exact: false }).first().click();
  await page.getByLabel("Source name", { exact: true }).fill("Audit source");
  await page.getByLabel("Source text", { exact: true }).fill("Evidence can still be edited in this tab.");
  await expect(page.getByLabel("Source text", { exact: true })).toHaveValue("Evidence can still be edited in this tab.");
  expect(errors).toEqual([]);
});

test("output tabs support keyboard navigation, named panels, and unique answer landmarks", async ({ page }) => {
  await mockBackend(page);
  await ask(page);
  await page.locator("#composer").fill("What evidence should we collect?");
  await page.getByRole("button", { name: "Send question to council" }).click();
  const first = page.getByRole("region", { name: "Council response, answer 1", exact: true });
  await expect(page.getByRole("region", { name: "Council response, answer 2", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("A better decision");
  const regionNames = await page.getByRole("region").evaluateAll(elements => elements.map(element => element.getAttribute("aria-label")));
  expect(new Set(regionNames).size).toBe(regionNames.length);
  const final = first.getByRole("tab", { name: "Answer", exact: true });
  const answers = first.getByRole("tab", { name: /Perspectives/ });
  const reviews = first.getByRole("tab", { name: /How they compared/ });
  await final.focus();
  await page.keyboard.press("ArrowRight");
  await expect(answers).toBeFocused();
  await expect(answers).toHaveAttribute("aria-selected", "true");
  await expect(final).toHaveAttribute("tabindex", "-1");
  const panel = first.getByRole("tabpanel", { name: /Perspectives/ });
  await expect(panel).toHaveAttribute("id", await answers.getAttribute("aria-controls"));
  await page.keyboard.press("Tab");
  await expect(panel).toBeFocused();
  await answers.focus();
  await page.keyboard.press("End");
  await expect(reviews).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(final).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(reviews).toBeFocused();
  await page.keyboard.press("Home");
  await expect(final).toBeFocused();
  await expect(first.getByRole("tabpanel", { name: "Answer", exact: true })).toBeVisible();
});

test("simple arrival keeps one question action and reveals advanced tools on request", async ({ page }) => {
  await mockBackend(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "What’s on your mind?" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Council configuration" })).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Compare options", exact: true })).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Forecast ledger", exact: true })).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Send question to council" })).toHaveText("Ask");
  await openOptions(page);
  await expect(page.getByRole("button", { name: "Compare options", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Compare options", exact: true }).click();
  await expect(page.getByLabel("Option 1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Include Analyst" })).toBeVisible();
  await expect(page.locator(".expert-parameters").first()).not.toBeVisible();
});
