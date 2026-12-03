// The Raven guide (task 9a). The tour test taps nothing but the Raven's button, from the landing page to the reveal.
import { expect, test, type Page } from "@playwright/test";
import { SAMPLE, chainSettled } from "./helpers";

const raven = (page: Page) => page.getByTestId("raven-do");
const line = (page: Page) => page.getByRole("complementary", { name: "Guide" }).getByRole("status");

/** Every label the tour may show, in order. The demo clock keeps running, so a slow machine may see a later one sooner. */
const TOUR = [
  "Run the experiment",
  "Fill a sample for me",
  "Use a sample heir",
  "Sign me in (demo)",
  "Thirty days is fine",
  "⚡ Throw the switch",
  "Open the vitals",
  "Open the invitation",
  "Accept as Aisha (demo)",
  "Back to the owner's vitals",
  "Skip to a missed check-in",
  "Miss all three",
  "Let it lapse",
  "Go to the will",
  "Sign in as Aisha (demo)",
  "Paste and reanimate",
  "Start over",
] as const;

/** Labels a slow run may skip: the demo clock can reach a missed check-in on its own while we watch. */
const MAY_SKIP = new Set<string>(["Skip to a missed check-in"]);

test("the guided tour: landing page to the reveal with only the Raven's button", async ({ page }) => {
  await page.goto("/");
  await expect(raven(page)).toHaveText("Run the experiment");

  const seen: string[] = [];
  for (let taps = 0; taps < 30; taps++) {
    const label = ((await raven(page).textContent()) ?? "").trim();
    expect(TOUR as readonly string[], `"${label}" is part of the tour`).toContain(label);
    // the tour only moves forward
    if (seen.length) expect(TOUR.indexOf(label as (typeof TOUR)[number])).toBeGreaterThan(TOUR.indexOf(seen.at(-1) as (typeof TOUR)[number]));
    seen.push(label);
    if (label === "Start over") break;

    // a chain page opens with a read; the page refuses writes until it answers, just as for a person
    await chainSettled(page);
    await raven(page).click();
    await expect(raven(page)).not.toHaveText(label, { timeout: 30_000 });
  }

  // every step of the tour was shown, in order
  expect(seen.at(-1)).toBe("Start over");
  for (const label of TOUR) if (!MAY_SKIP.has(label)) expect(seen, `the tour showed "${label}"`).toContain(label);

  // the reveal holds exactly what went in (the Raven filled the sample letter on the operating table)
  await expect(page).toHaveURL(/\/claim$/);
  const reveal = page.getByRole("region", { name: "What was left for you" });
  await expect(reveal.locator("pre")).toHaveText(SAMPLE);
  await expect(line(page)).toHaveText("It lives again. No lawyer, no company, no early release. That's DeadBolt.");

  // and "Start over" wipes the demo and goes home
  await raven(page).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(raven(page)).toHaveText("Run the experiment");
  expect(await page.evaluate(() => localStorage.getItem("deadbolt.vault.v1"))).toBeNull();
});

test("hush and wake the Raven from the keyboard; the choice survives a reload", async ({ page }) => {
  await page.goto("/");
  const bird = page.getByRole("button", { name: "Hush the raven" });
  await expect(bird).toHaveAttribute("aria-expanded", "true");
  await expect(line(page)).toHaveText(/Your keys die with you\./);

  await page.getByRole("button", { name: "Hush", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(raven(page)).toBeHidden();
  const wake = page.getByRole("button", { name: "Ask the raven what to do next" });
  await expect(wake).toHaveAttribute("aria-expanded", "false");
  const box = await wake.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);

  await page.reload();
  await expect(raven(page)).toBeHidden();

  await wake.focus();
  await page.keyboard.press("Enter");
  await expect(raven(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Hush the raven" })).toHaveAttribute("aria-expanded", "true");

  // "Run the 60-second experiment" wakes a hushed Raven, so the tour has its guide
  await page.getByRole("button", { name: "Hush", exact: true }).click();
  await page.getByRole("link", { name: "Run the 60-second experiment" }).click();
  await expect(page).toHaveURL(/\/table$/);
  await expect(raven(page)).toHaveText("Fill a sample for me");
});

test("when the chain is cut, the Raven says so plainly and its button restores it", async ({ page }) => {
  await page.goto("/");
  for (const label of ["Run the experiment", "Fill a sample for me", "Use a sample heir", "Sign me in (demo)", "Thirty days is fine", "⚡ Throw the switch", "Open the vitals"]) {
    await expect(raven(page)).toHaveText(label, { timeout: 30_000 });
    await raven(page).click();
  }
  await expect(page).toHaveURL(/\/vitals$/);
  await chainSettled(page);
  await page.getByRole("button", { name: "Cut the chain" }).click();
  await expect(raven(page)).toHaveText("Restore the chain (demo)");
  await expect(line(page)).toHaveText(/The chain has gone quiet\. .* I won't pretend anything opened\./);
  await raven(page).click();
  await expect(page.getByText(/Can't reach the chain/)).toHaveCount(0, { timeout: 30_000 });
  await expect(raven(page)).not.toHaveText("Restore the chain (demo)");
});
