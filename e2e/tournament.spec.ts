import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { openAsPlayer } from "./fixtures/compose-navigation";
import { expect, integrationSuite, test } from "./support/fixtures";
import { acceptedMirrorLog, writeSolution } from "./support/editor";

async function expectStanding(
  page: Page,
  username: string,
  values: Record<"Played" | "Wins" | "Draws" | "Points", string>,
) {
  const table = page.getByRole("table");
  const row = table.getByRole("rowheader", { name: username, exact: true }).locator("..");
  for (const [column, value] of Object.entries(values)) {
    const index = await table
      .getByRole("columnheader", { name: column, exact: true })
      .evaluate((header) => (header as HTMLTableCellElement).cellIndex);
    await expect(row.locator(":scope > th, :scope > td").nth(index)).toHaveText(value);
  }
}

integrationSuite();
test("organizer publishes a round-robin, players join and play, and final standings are visible", async ({
  players,
}) => {
  // Given
  const organizer = await players.create("organize", "organizer");
  const first = await players.create("cup-a");
  const second = await players.create("cup-b");
  const slug = `e2e-${randomUUID()}`;
  const title = `E2E Round Robin ${slug}`;
  await openAsPlayer(organizer.page, "/organizer/tournaments", organizer.username);

  // When
  await organizer.page.getByLabel("Title", { exact: true }).fill(title);
  await organizer.page.getByLabel("Slug", { exact: true }).fill(slug);
  await organizer.page
    .getByLabel("Description", { exact: true })
    .fill("Isolated round-robin browser verification.");
  await organizer.page.getByRole("button", { name: "Create draft", exact: true }).click();

  // Then
  await expect(
    organizer.page.getByRole("heading", { name: "Edit draft", exact: true }),
  ).toBeVisible();

  // When
  await organizer.page.getByLabel("Tournament challenge").selectOption("mirror-log");
  await organizer.page
    .getByRole("button", { name: "Publish and open registration", exact: true })
    .click();

  // Then
  await expect(organizer.page).toHaveURL(/\/tournaments\/[\da-f-]+$/);
  const heading = organizer.page.getByRole("heading", { name: title, exact: true });
  await expect(heading).toBeVisible();
  const header = heading.locator("..");
  await expect(header.getByText(/^(Registration open|Registration)$/)).toBeVisible();
  const boardURL = organizer.page.url();

  // When
  for (const player of [first, second]) {
    await openAsPlayer(player.page, boardURL, player.username);
    await player.page
      .getByRole("button", { name: "Join tournament", exact: true })
      .click();
    // Then
    await expect(player.page.getByText("Registered", { exact: true })).toBeVisible();
  }
  await organizer.page
    .getByRole("button", { name: "Refresh results", exact: true })
    .click();

  // Then
  await expect(
    organizer.page.getByRole("button", {
      name: "Close registration and start",
      exact: true,
    }),
  ).toBeEnabled();

  // When
  await organizer.page
    .getByRole("button", { name: "Close registration and start", exact: true })
    .click();

  // Then
  await expect(header.getByText(/^(running|In progress)$/)).toBeVisible();
  const fixture = organizer.page
    .getByRole("heading", { name: "Matches", exact: true })
    .locator("..")
    .getByRole("listitem")
    .filter({ hasText: first.username })
    .filter({ hasText: second.username });
  await expect(fixture.getByText(/^(unscheduled|Not activated)$/)).toBeVisible();

  // When
  await fixture.getByRole("button", { name: /^(Schedule|Activate) match$/ }).click();

  // Then
  await expect(fixture.getByText(/^(pending|Ready check)$/)).toBeVisible();

  // When
  for (const player of [first, second]) {
    await player.page
      .getByRole("button", { name: "Refresh results", exact: true })
      .click();
    await player.page.getByRole("link", { name: "Open match", exact: true }).click();
    await expect(player.page).toHaveURL(/\/arena\/match\/[\da-f-]+$/);
    await player.page
      .getByRole("button", { name: "Confirm readiness", exact: true })
      .click();
  }

  // Then
  await expect(
    first.page.getByRole("heading", { name: "Mirror Log", exact: true }),
  ).toBeVisible();
  await expect(
    second.page.getByRole("heading", { name: "Mirror Log", exact: true }),
  ).toBeVisible();

  // When
  await organizer.page
    .getByRole("button", { name: "Refresh results", exact: true })
    .click();

  // Then
  await expect(fixture.getByText(/^(running|In progress)$/)).toBeVisible();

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

  // When
  await organizer.page
    .getByRole("button", { name: "Refresh results", exact: true })
    .click();

  // Then
  await expect(fixture.getByText(/^finished$/i)).toBeVisible();
  await expect(
    organizer.page.getByRole("button", { name: "Finalize tournament", exact: true }),
  ).toBeEnabled();

  // When
  await organizer.page
    .getByRole("button", { name: "Finalize tournament", exact: true })
    .click();

  // Then
  await expect(header.getByText(/^completed$/i)).toBeVisible();
  await expectStanding(organizer.page, first.username, {
    Played: "1",
    Wins: "1",
    Draws: "0",
    Points: "3",
  });
  await expectStanding(organizer.page, second.username, {
    Played: "1",
    Wins: "0",
    Draws: "0",
    Points: "0",
  });
});
