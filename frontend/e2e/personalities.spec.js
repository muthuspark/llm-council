import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const config = JSON.parse(execFileSync(`${root}.venv/bin/python`, ["-c", `
import json
from backend.config import resolve_model, COUNCIL_MODELS, CHAIRMAN_MODEL
from backend.personalities import AVAILABLE_EXPERTS
print(json.dumps(dict(models=AVAILABLE_EXPERTS, council=COUNCIL_MODELS, chairman=CHAIRMAN_MODEL,
    experts=[resolve_model(id) for id in AVAILABLE_EXPERTS], local_models=['qwen3.6:35b-a3b'],
    ollama=dict(ready=True, local_only=True, concurrency=1))))
`], { cwd: root, encoding: "utf8" }));

async function setup(page) {
  const requests = [];
  await page.route("http://localhost:8001/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/config") return route.fulfill({ json: config });
    if (path === "/api/conversations" && route.request().method() === "POST")
      return route.fulfill({ json: { id: "personality-test", title: "New conversation", messages: [] } });
    if (path.endsWith("/message/stream")) {
      requests.push(route.request().postDataJSON());
      return route.fulfill({ status: 503, json: { detail: "Test paused before inference" } });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("/");
  await expect(page.locator("#composer")).toBeEnabled();
  return requests;
}

test("famous personalities load portraits and send their full prompts, ignoring archived overrides", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("council.local.experts", JSON.stringify(["analyst", "skeptic"]));
    localStorage.setItem("council.local.chairman", JSON.stringify("moderator"));
    localStorage.setItem("council.local.settings", JSON.stringify({ analyst: { system_prompt: "Old generic prompt" } }));
  });
  const requests = await setup(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  for (const expert of config.experts) {
    await expect(page.getByRole("checkbox", { name: `Include ${expert.name}` })).toBeVisible();
    await expect(page.locator(`.council-panel .expert-${expert.id} img`).first()).toBeVisible();
    await expect.poll(() => page.locator(`.council-panel .expert-${expert.id} img`).first().evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  }
  await page.getByText("Portrait sources", { exact: true }).click();
  await expect(page.getByRole("link", { name: "Elon Musk", exact: true })).toHaveAttribute("href", /commons.wikimedia.org/);
  await page.getByRole("button", { name: "Close council configuration" }).click();
  await page.locator("#composer").fill("Should I take a new direction in my work?");
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect.poll(() => requests.length).toBe(1);
  expect(requests[0].models).toEqual(config.council);
  expect(requests[0].chairman).toBe("benjamin-franklin");
  for (const expert of config.experts) {
    expect(requests[0].expert_settings[expert.id].system_prompt).toBe(expert.system_prompt);
  }
});

test("portraits fail gracefully and the council fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/portraits/elon-musk.jpg", route => route.abort());
  await setup(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.locator(".council-panel .expert-elon-musk").first()).toHaveText("EM");
  await page.getByRole("checkbox", { name: "Include Elon Musk" }).uncheck();
  await page.getByRole("checkbox", { name: "Include Benjamin Franklin" }).check();
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});


test("meet the council reveals human choices and updates the actual invitation", async ({ page }) => {
  const requests = await setup(page);
  await expect(page.getByRole("checkbox", { name: "Invite Marie Curie" })).not.toBeVisible();
  await page.locator(".council-intro > summary").click();
  for (const expert of config.experts) {
    if (config.council.includes(expert.id)) await page.getByRole("checkbox", { name: `Invite ${expert.name}` }).uncheck();
  }
  await expect(page.getByText("Choose at least one perspective before asking.")).toBeVisible();
  await page.locator("#composer").fill("What should I test first?");
  await expect(page.getByRole("button", { name: "Send question to council" })).toBeDisabled();
  await page.getByRole("checkbox", { name: "Invite Marie Curie" }).check();
  await page.locator(".council-intro > summary").click();
  await page.getByRole("button", { name: "Send question to council" }).click();
  await expect.poll(() => requests.length).toBe(1);
  expect(requests[0].models).toEqual(["marie-curie"]);
});
