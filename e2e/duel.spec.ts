import type { Page } from "@playwright/test";
import { expect, integrationSuite, test } from "./support/fixtures";
import { acceptedMirrorLog, writeSolution } from "./support/editor";

async function openArena(page: Page, username: string) {
  // SSR shares the one-minute /auth/me quota across browser contexts.
  // Retry only the initial read if a signed-in player sees the guest page.
  const guest = page.getByRole("link", { name: "Sign in to queue", exact: true });
  const start = page.getByRole("button", { name: "Start matchmaking", exact: true });
  await expect
    .poll(
      async () => {
        await page.goto("/arena");
        await expect(start.or(guest)).toBeVisible();
        return guest.isVisible();
      },
      { intervals: [5000, 10000, 15000], timeout: 80000 },
    )
    .toBe(false);
  await expect(page.getByRole("banner")).toContainText(username);
  await expect(start).toBeEnabled();
}

integrationSuite();
test("two players find a duel, confirm readiness and receive a Judge-backed result", async ({
  players,
}) => {
  // Given
  const first = await players.create("duel-a");
  const second = await players.create("duel-b");
  await Promise.all([
    openArena(first.page, first.username),
    openArena(second.page, second.username),
  ]);

  // When
  const firstQueued = first.page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/matches/queue") &&
      response.request().method() === "POST",
  );
  await first.page
    .getByRole("button", { name: "Start matchmaking", exact: true })
    .click();

  // Then
  const queued = await firstQueued;
  expect(queued.ok()).toBe(true);
  expect(await queued.json()).toMatchObject({ status: "queued" });
  await expect(first.page.getByRole("button", { name: /^Searching/ })).toBeVisible();

  // When
  await second.page
    .getByRole("button", { name: "Start matchmaking", exact: true })
    .click();

  // Then
  await expect(first.page.getByRole("dialog", { name: "Match found" })).toBeVisible();
  await expect(second.page.getByRole("dialog", { name: "Match found" })).toBeVisible();

  // When
  await first.page.getByRole("button", { name: "Accept match", exact: true }).click();

  // Then
  await expect(
    first.page.getByRole("button", { name: "Accepted", exact: true }),
  ).toBeDisabled();

  // When
  await second.page.getByRole("button", { name: "Accept match", exact: true }).click();

  // Then
  await expect(first.page).toHaveURL(/\/arena\/match\/[\da-f-]+$/);
  await expect(second.page).toHaveURL(first.page.url());
  await expect(
    first.page.getByRole("heading", { name: "Mirror Log", exact: true }),
  ).toBeVisible();
  await expect(
    second.page.getByRole("heading", { name: "Mirror Log", exact: true }),
  ).toBeVisible();

  // When
  await writeSolution(first.page, acceptedMirrorLog, true);
  await first.page.getByRole("button", { name: "Submit", exact: true }).click();

  // Then
  await expect(first.page.getByText("Verdict: Accepted", { exact: false })).toBeVisible({
    timeout: 60_000,
  });
  await expect(first.page.getByRole("dialog", { name: "You won the match" })).toBeVisible(
    {
      timeout: 60_000,
    },
  );
  await expect(
    second.page.getByRole("dialog", { name: "Opponent won the match" }),
  ).toBeVisible({
    timeout: 60_000,
  });
});
