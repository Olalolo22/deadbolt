import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { KINDS } from "../src/app/table/kinds";

export const SAMPLE = KINDS.letter.sample;
export const PASSWORD = "a password only I know";
export const HEIR = "Aisha Bello";

export interface Made {
  /** The heir's card, "DB1-1-…". */
  card: string;
  /** The invitation link printed on the card. */
  inviteUrl: string;
  /** The sealed backup (DBB2-…), read from the downloaded file. Empty unless `seal` was asked for. */
  backup: string;
}

/**
 * Walk the Operating Table: sample letter, heir, 30 days by email, sign in, throw the switch.
 * Stays on the "keepsakes" step, where shard A and the printable card are in the page.
 */
export async function createVault(page: Page, opts: { seal?: boolean } = {}): Promise<Made> {
  await page.goto("/table");
  await main(page).getByRole("button", { name: "Use a sample letter" }).click();
  await main(page).getByRole("button", { name: "Next", exact: true }).click();
  await page.getByLabel("Heir's name").fill(HEIR);
  await page.getByLabel("Heir's email").fill("aisha@example.com");
  await main(page).getByRole("button", { name: "Next", exact: true }).click();
  await main(page).getByRole("button", { name: "Continue with Google" }).click();
  await main(page).getByRole("button", { name: "Next", exact: true }).click();
  await main(page).getByRole("button", { name: /Throw the switch/ }).click();
  await expect(main(page).getByRole("link", { name: /Open vitals/ })).toBeVisible();

  const card = (await page.locator("code", { hasText: /^DB1-1-/ }).first().textContent()) ?? "";
  expect(card).toMatch(/^DB1-1-[0-9a-f]+$/);
  const printed = (await page.locator("[data-print-only]").textContent()) ?? "";
  const inviteUrl = /https?:\/\/\S+\/invite#t=[0-9a-f]+/.exec(printed)?.[0] ?? "";
  expect(inviteUrl).not.toBe("");

  let backup = "";
  if (opts.seal) {
    await main(page).getByRole("button", { name: "Seal my backup (shard B)" }).click();
    await page.getByLabel(/^Password/).fill(PASSWORD);
    await page.getByLabel("Type it again").fill(PASSWORD);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      main(page).getByRole("button", { name: "Seal and download" }).click(),
    ]);
    const text = readFileSync((await download.path())!, "utf8");
    backup = text.split("\n").find((l) => l.startsWith("DBB2-")) ?? "";
    expect(backup).not.toBe("");
  }
  return { card, inviteUrl, backup };
}

/** Go to a page with the top-bar link, so the app (and its in-memory chain) isn't reloaded. */
export async function goTo(page: Page, name: "Vitals" | "Claim" | "Operate") {
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name }).click();
  await expect(page).toHaveURL(new RegExp(`/${name === "Operate" ? "table" : name.toLowerCase()}$`));
  if (name !== "Operate") await chainSettled(page);
}

/** The page's own content. The Raven (fixed, outside #app) repeats some labels, e.g. "⚡ Throw the switch". */
export const main = (page: Page) => page.locator("#app");

export const badge = (page: Page) => page.getByTestId("state-badge");
/** The app's own alerts (Next.js also has a route announcer with role="alert", outside #app). */
export const alerts = (page: Page) => page.locator("#app").getByRole("alert");

/** A chain page opens with "Reading your vault from the chain…". Writes are refused until it answers. */
export async function chainSettled(page: Page) {
  await expect(page.getByText("Reading your vault from the chain…")).toHaveCount(0);
}
export const headline = (page: Page) => page.getByRole("heading", { level: 1 });

/** On Vitals: freeze the demo clock so assertions don't race a ticking day count. */
export async function pause(page: Page) {
  await main(page).getByRole("button", { name: "Pause", exact: true }).click();
}
export const skipToGrace = (page: Page) => main(page).getByRole("button", { name: "Skip to grace" }).click();
export const skipToRelease = (page: Page) => main(page).getByRole("button", { name: "Skip to release" }).click();

/** From Vitals, open the heir's invitation link (client-side, keeping the in-memory chain). */
export async function openInvitation(page: Page) {
  await main(page).getByRole("link", { name: /See the heir's invitation/ }).click();
  await expect(headline(page)).toHaveText("You've been named.");
  await chainSettled(page);
}

export async function acceptInvitation(page: Page) {
  await main(page).getByRole("button", { name: "Accept with Google" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Accepted as aisha@example.com." })).toBeVisible();
}

/** The reveal panel: it must hold exactly what the owner put in. */
export async function expectRevealed(page: Page) {
  const reveal = page.getByRole("region", { name: "What was left for you" });
  await expect(reveal).toBeVisible();
  await expect(reveal.locator("pre")).toHaveText(SAMPLE);
  return reveal;
}

export async function noSidewaysScroll(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(1);
}
