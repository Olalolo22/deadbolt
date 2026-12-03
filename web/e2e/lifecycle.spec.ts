// End-to-end tests (design.md, "Testing Strategy"), at 390px and 1366px (see playwright.config.ts).
// Everything runs in demo mode: the chain, the sign-in and the clock are simulated; the encryption is real.
import { expect, test } from "@playwright/test";
import {
  HEIR,
  alerts,
  main,
  PASSWORD,
  SAMPLE,
  acceptInvitation,
  badge,
  createVault,
  expectRevealed,
  goTo,
  headline,
  noSidewaysScroll,
  openInvitation,
  pause,
  skipToGrace,
  skipToRelease,
} from "./helpers";

test.describe("the lifecycle", () => {
  test("create → skip to grace → check in → back to ALIVE", async ({ page }) => {
    await createVault(page);
    await main(page).getByRole("link", { name: /Open vitals/ }).click();
    await pause(page);
    await expect(headline(page)).toHaveText("Subject is alive.");

    await skipToGrace(page);
    await expect(badge(page)).toHaveText("GRACE");
    await expect(headline(page)).toHaveText("Grace period. Tap to live.");

    await main(page).getByRole("button", { name: "I'm alive", exact: true }).click();
    await expect(badge(page)).toHaveText("ALIVE");
    await expect(headline(page)).toHaveText("Subject is alive.");
    // the check-in is written in the notebook, signed by the owner
    await expect(page.getByText(/Check-in signed by owner@example\.com/).first()).toBeVisible();
  });

  test("full run under 120 s: create → missed check-in → grace → release → claim → reveal", async ({ page }) => {
    const t0 = Date.now();
    const made = await createVault(page);
    await main(page).getByRole("link", { name: /Open vitals/ }).click();

    // the heir accepts the invitation first (the normal route needs it)
    await pause(page);
    await openInvitation(page);
    await acceptInvitation(page);
    await goTo(page, "Vitals");
    await expect(page.getByText(/accepted as aisha@example\.com\. Not them\?/)).toBeVisible();

    // a missed check-in, in real demo time: 5 days a second, so day 30 arrives in about 6 s
    // (longer if headless Chromium drops frames: the demo clock never jumps more than 100 ms per frame)
    await main(page).getByRole("button", { name: "5 days/s", exact: true }).click();
    await expect(badge(page)).toHaveText("FLATLINE", { timeout: 60_000 });
    await expect(headline(page)).toHaveText(/Check-in missed \(\d of 3\)\./);
    await pause(page);
    await skipToGrace(page);
    await expect(badge(page)).toHaveText("GRACE");
    await skipToRelease(page);
    await expect(badge(page)).toHaveText("RESURRECTED");
    await expect(headline(page)).toHaveText("It has risen.");
    await expect(main(page).getByRole("button", { name: "I'm alive", exact: true })).toBeDisabled();

    // the heir's notice was sent, plainly
    await expect(page.getByText("Something was left for you", { exact: true })).toBeVisible();

    // claim: sign in as the heir, paste the card, reanimate
    await goTo(page, "Claim");
    await expect(page.getByTestId("tomb-meta")).toHaveText("shard C · released");
    await expect(page.getByTestId("tomb")).toHaveAttribute("data-open", "true");
    await main(page).getByRole("button", { name: "Sign in as the heir (Google)" }).click();
    await expect(page.getByTestId("released-box")).toHaveText(/^DB1-3-[0-9a-f]+$/);
    await page.getByLabel(/Your shard/).fill(made.card);
    await main(page).getByRole("button", { name: "Reanimate", exact: true }).click();
    await expectRevealed(page);

    expect(Date.now() - t0).toBeLessThan(120_000);
  });

  test("the check-in page: state-aware copy, a signed check-in, and too late", async ({ page }) => {
    await createVault(page);
    await main(page).getByRole("link", { name: /Open vitals/ }).click();
    await pause(page);
    await skipToGrace(page);
    await expect(badge(page)).toHaveText("GRACE");

    await main(page).getByRole("link", { name: /Open the check-in page/ }).click();
    await expect(headline(page)).toHaveText("This is your last warning.");
    await expect(page.getByText(/your vault opens for Aisha Bello\. One tap stops it\./)).toBeVisible();
    await expect(page.getByText(/Signed by owner@example\.com/)).toBeVisible();
    await main(page).getByRole("button", { name: "I'm alive", exact: true }).click();
    await expect(headline(page)).toHaveText("Got it. You're alive.");
    await expect(page.getByText(/Recorded on the chain/)).toBeVisible();

    await goTo(page, "Vitals");
    await expect(headline(page)).toHaveText("Subject is alive.");

    // once released, the page says too late and the button is disabled
    await skipToRelease(page);
    await expect(badge(page)).toHaveText("RESURRECTED");
    await main(page).getByRole("link", { name: /Open the check-in page/ }).click();
    await expect(headline(page)).toHaveText("Too late.");
    await expect(main(page).getByRole("button", { name: "I'm alive", exact: true })).toBeDisabled();
  });
});

test.describe("when the chain can't be read", () => {
  test("cut during grace: nothing is released, claimed or sent until it is restored", async ({ page }) => {
    await createVault(page);
    await main(page).getByRole("link", { name: /Open vitals/ }).click();
    await pause(page);
    await openInvitation(page);
    await acceptInvitation(page);
    await goTo(page, "Vitals");
    await skipToGrace(page);
    await expect(badge(page)).toHaveText("GRACE");

    // cut the chain, then let its clock run past the release time while we can't see it
    await main(page).getByRole("button", { name: "Cut the chain" }).click();
    await expect(page.getByText(/Can't reach the chain\. Showing what it last told us \(day \d{3}\)\./)).toBeVisible();
    await skipToRelease(page);

    await expect(badge(page)).toHaveText("GRACE · last seen");
    await expect(headline(page)).toHaveText("Grace period. Tap to live.");
    await expect(page.getByText("It has risen.")).toHaveCount(0);
    await expect(page.getByText("Something was left for you")).toHaveCount(0);
    // writes are refused: "wasn't sent, nothing changed"
    await main(page).getByRole("button", { name: "I'm alive", exact: true }).click();
    await expect(page.getByText(/your check-in wasn't sent\. Nothing changed\./).first()).toBeVisible();
    await expect(badge(page)).toHaveText("GRACE · last seen");

    // the claim page can't tell, won't guess, and points to break-glass
    await goTo(page, "Claim");
    await expect(page.getByTestId("tomb-meta")).toHaveText("chain unreachable");
    await expect(page.getByTestId("tomb")).not.toHaveAttribute("data-open", "true");
    await expect(page.getByTestId("released-box")).toContainText("we can't tell yet whether shard C has been released. We won't guess.");
    await expect(page.getByTestId("released-box")).toContainText("break-glass route");
    await expect(main(page).getByRole("button", { name: "Sign in as the heir (Google)" })).toHaveCount(0);
    await main(page).getByRole("button", { name: "Reanimate", exact: true }).click();
    await expect(alerts(page).filter({ hasText: "We won't guess." })).toContainText("Can't reach the chain right now, so shard C can't be requested.");
    await expect(page.getByRole("region", { name: "What was left for you" })).toHaveCount(0);

    // restore: it catches up on the missed time, and only then does the release show
    await goTo(page, "Vitals");
    await main(page).getByRole("button", { name: "Restore the chain" }).click();
    await expect(page.getByText(/Can't reach the chain/)).toHaveCount(0, { timeout: 30_000 });
    await expect(badge(page)).toHaveText("RESURRECTED");
    await expect(headline(page)).toHaveText("It has risen.");
    await expect(page.getByText("Something was left for you", { exact: true })).toBeVisible();
    await expect(page.getByText(/Back in contact with the chain\. Caught up \d+ days? we couldn't see\./)).toBeVisible();
  });

  test("break-glass opens the vault with the chain cut: card + sealed backup + password", async ({ page }) => {
    const made = await createVault(page, { seal: true });
    await main(page).getByRole("link", { name: /Open vitals/ }).click();
    await pause(page);
    await main(page).getByRole("button", { name: "Cut the chain" }).click();
    await expect(page.getByText(/Can't reach the chain\./)).toBeVisible();

    await goTo(page, "Claim");
    await expect(page.getByTestId("tomb-meta")).toHaveText("chain unreachable");
    await page.getByText("Chain gone silent? Use the break-glass route").click();
    // the trade-off is stated next to the route
    await expect(page.getByText(/could open the vault early\. That is on purpose\./)).toBeVisible();

    await page.getByLabel(/Your shard/).fill(made.card);
    await page.getByLabel(/Sealed backup/).fill(made.backup);

    // a wrong password reveals nothing
    await page.getByLabel("Backup password").fill("not the password at all");
    await main(page).getByRole("button", { name: "Break the glass" }).click();
    await expect(alerts(page).filter({ hasText: "Wrong password" })).toHaveText("Wrong password, or that backup belongs to another vault.");
    await expect(page.getByRole("region", { name: "What was left for you" })).toHaveCount(0);

    await page.getByLabel("Backup password").fill(PASSWORD);
    await main(page).getByRole("button", { name: "Break the glass" }).click();
    const reveal = await expectRevealed(page);
    await expect(reveal.getByText(/opened by break-glass on day \d{3}/)).toBeVisible();
    // still no chain, and still nothing released
    await expect(page.getByTestId("tomb-meta")).toHaveText("chain unreachable");
  });

  test("the demo helpers on Claim: paste the demo card and the backup sealed in this demo", async ({ page }) => {
    await createVault(page, { seal: true });
    await main(page).getByRole("link", { name: /Open vitals/ }).click();
    await goTo(page, "Claim");
    await main(page).getByRole("button", { name: "Paste the demo heir's shard" }).click();
    await expect(page.getByLabel(/Your shard/)).toHaveValue(/^DB1-1-/);
    await page.getByText("Chain gone silent? Use the break-glass route").click();
    await main(page).getByRole("button", { name: "Paste the backup sealed in this demo" }).click();
    await expect(page.getByLabel(/Sealed backup/)).toHaveValue(/^DBB2-/);
    await page.getByLabel("Backup password").fill(PASSWORD);
    await main(page).getByRole("button", { name: "Break the glass" }).click();
    await expectRevealed(page);
  });
});

test.describe("errors the heir can meet", () => {
  test("still locked: the owner may still be alive", async ({ page }) => {
    const made = await createVault(page);
    await main(page).getByRole("link", { name: /Open vitals/ }).click();
    await goTo(page, "Claim");
    await expect(page.getByTestId("released-box")).toHaveText(/^Locked by the chain clock\. Opens in .* if no check-in arrives\.$/);
    await page.getByLabel(/Your shard/).fill(made.card);
    await main(page).getByRole("button", { name: "Reanimate", exact: true }).click();
    await expect(alerts(page).filter({ hasText: "still locked" })).toHaveText("Shard C is still locked. The owner may still be alive.");
  });

  test("invalid, duplicate and wrong-vault shards, each with its own message", async ({ page, browser }) => {
    // a second vault, made in its own context, supplies a card that belongs to somebody else
    const other = await browser.newContext({ viewport: page.viewportSize() });
    const otherPage = await other.newPage();
    const stranger = await createVault(otherPage);
    await other.close();

    await createVault(page);
    await main(page).getByRole("link", { name: /Open vitals/ }).click();
    await pause(page);
    await openInvitation(page);
    await acceptInvitation(page);
    await goTo(page, "Vitals");
    await skipToRelease(page);
    await expect(badge(page)).toHaveText("RESURRECTED");
    await goTo(page, "Claim");
    await main(page).getByRole("button", { name: "Sign in as the heir (Google)" }).click();
    // the simulated chain takes a moment to answer; then shard C shows
    await expect(page.getByTestId("released-box")).toHaveText(/^DB1-3-[0-9a-f]+$/);
    const shardC = (await page.getByTestId("released-box").textContent()) ?? "";

    const card = page.getByLabel(/Your shard/);
    const error = alerts(page).filter({ hasText: /\S/ });
    const reanimate = main(page).getByRole("button", { name: "Reanimate", exact: true });

    await card.fill("this is not a shard");
    await reanimate.click();
    await expect(error).toHaveText("That doesn't look like a DeadBolt shard.");

    await card.fill(shardC); // C twice is still one shard
    await reanimate.click();
    await expect(error).toHaveText("You need two different shards.");

    await card.fill(stranger.card);
    await reanimate.click();
    await expect(error).toHaveText("The parts don't fit. That shard belongs to another vault.");
    await expect(page.getByRole("region", { name: "What was left for you" })).toHaveCount(0);
  });

  test("the heir never accepted: the normal route is closed and break-glass is the pointer", async ({ page }) => {
    await createVault(page);
    await main(page).getByRole("link", { name: /Open vitals/ }).click();
    await pause(page);
    await expect(page.getByText(`${HEIR} hasn't accepted yet.`)).toBeVisible();
    await skipToRelease(page);
    await expect(badge(page)).toHaveText("RESURRECTED");
    await goTo(page, "Claim");
    await expect(page.getByTestId("released-box")).toHaveText(
      `${HEIR} never accepted the invitation, so the normal route is unavailable. Use the break-glass route below.`,
    );
    await expect(main(page).getByRole("button", { name: "Sign in as the heir (Google)" })).toHaveCount(0);
    await main(page).getByRole("button", { name: "Reanimate", exact: true }).click();
    await expect(alerts(page).filter({ hasText: "never accepted" })).toContainText("Use the break-glass route below.");
  });
});

test.describe("after the owner seals again", () => {
  test("the old invitation and the old card say they were retired", async ({ page }) => {
    const made = await createVault(page, { seal: true });
    await main(page).getByRole("link", { name: /Open vitals/ }).click();
    await pause(page);

    // change the contents: the same heir, sealed again with the sealed backup as proof
    await page.getByText("Change your heir or what's inside").click();
    await main(page).getByRole("button", { name: "Use the sample letter (demo)" }).click();
    await main(page).getByRole("button", { name: "Paste my demo backup" }).first().click();
    await page.getByLabel("Backup password").first().fill(PASSWORD);
    await main(page).getByRole("button", { name: "Seal it again" }).click();
    // the owner lands on the keepsakes step, with the new card to print
    await expect(page).toHaveURL(/\/table$/);
    await expect(page.getByText(/Sealed again for Aisha Bello\./)).toBeVisible();

    // the old invitation (a full page load: the vault comes back from storage)
    await page.goto(made.inviteUrl);
    await expect(headline(page)).toHaveText("This invitation is no longer active.");
    await expect(main(page).getByRole("button", { name: "Accept with Google" })).toHaveCount(0);

    // the old card, on Claim
    await goTo(page, "Claim");
    await page.getByLabel(/Your shard/).fill(made.card);
    await main(page).getByRole("button", { name: "Reanimate", exact: true }).click();
    await expect(alerts(page).filter({ hasText: "retired" })).toHaveText(
      "That card was retired when the owner sealed the vault again. It doesn't open anything any more.",
    );

    // and in break-glass, the old card is refused the same way
    await page.getByText("Chain gone silent? Use the break-glass route").click();
    await page.getByLabel(/Sealed backup/).fill(made.backup);
    await page.getByLabel("Backup password").fill(PASSWORD);
    await main(page).getByRole("button", { name: "Break the glass" }).click();
    await expect(alerts(page).filter({ hasText: "retired" }).last()).toContainText("That card was retired");
  });
});

test.describe("every link page fits the screen", () => {
  test("no sideways scroll, and the main buttons are at least 44px tall", async ({ page }) => {
    await createVault(page);
    await main(page).getByRole("link", { name: /Open vitals/ }).click();
    await pause(page);

    const tall = async (name: string | RegExp) => {
      const box = await main(page).getByRole("button", { name }).first().boundingBox();
      expect(box, `${name}`).not.toBeNull();
      expect(box!.height, `${name} is at least 44px tall`).toBeGreaterThanOrEqual(44);
    };

    await noSidewaysScroll(page);
    await openInvitation(page);
    await noSidewaysScroll(page);
    await tall("Accept with Google");

    await goTo(page, "Claim");
    await noSidewaysScroll(page);
    await tall("Reanimate");
    await page.getByText("Chain gone silent? Use the break-glass route").click();
    await noSidewaysScroll(page);
    await tall("Break the glass");

    await goTo(page, "Vitals");
    await main(page).getByRole("link", { name: /Open the check-in page/ }).click();
    await expect(headline(page)).toHaveText("Still with us?");
    await noSidewaysScroll(page);
    await tall("I'm alive");
  });

  test("the empty states: no vault on this device", async ({ page }) => {
    await page.goto("/claim");
    await expect(page.getByTestId("released-box")).toHaveText("Nothing buried here yet. Assemble a vault on the operating table first.");
    await page.goto("/invite");
    await expect(headline(page)).toHaveText("Nothing here yet.");
    await page.goto("/pulse");
    await expect(headline(page)).toHaveText("Nothing to check in for.");
    await expect(main(page).getByRole("link", { name: "Make a vault" })).toBeVisible();
    // the demo secret is never in a page that has no vault
    await expect(page.getByText(SAMPLE.slice(0, 20))).toHaveCount(0);
  });
});
