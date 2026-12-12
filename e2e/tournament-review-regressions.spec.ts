import { expect, test } from "@playwright/test";
import { reviewOrganizer, reviewParticipant } from "./fixtures/single-elimination-review";
import { tournamentPolishFixtures } from "./fixtures/tournament-polish";
import { disableSpeculativePrefetch } from "./fixtures/compose-navigation";
import { createSingleEliminationFixture } from "../src/test/fixtures/tournament";

test.skip(
  process.env.PLAYWRIGHT_SINGLE_ELIMINATION_UI_REVIEW !== "1",
  "Uses the existing review API for server-rendered viewer sessions",
);

test.beforeEach(async ({ context }) => disableSpeculativePrefetch(context));

for (const panel of ["activity", "submissions"] as const) {
  test(`review: stalled ${panel} recovers through the shared deadline and scoped retry`, async ({
    page,
    context,
    baseURL,
  }) => {
    // Given
    await context.addCookies([
      { name: "review-role", value: "participant", url: baseURL! },
    ]);
    const fixtures = tournamentPolishFixtures(reviewParticipant);
    const board = fixtures.boards["shared-cup"];
    board.problems = board.problems!.slice(0, 1);
    let stalled = true;
    const requests: URL[] = [];
    await page.route("**/api/tournaments/shared-cup", (route) =>
      route.fulfill({ json: board }),
    );
    await page.route(
      (url) => url.pathname === "/api/tasks/id/task-1",
      (route) => {
        requests.push(new URL(route.request().url()));
        if (stalled) return;
        return route.fulfill({ json: { task: fixtures.challenge } });
      },
    );
    await page.clock.install();

    // When
    await page.goto(
      panel === "activity"
        ? "/tournaments/shared-cup/problems/task-1"
        : "/tournaments/shared-cup#submissions",
    );
    if (panel === "submissions")
      await page.getByRole("button", { name: "Load my submissions" }).click();

    // Then
    await expect(
      page.getByRole("button", {
        name: panel === "activity" ? /Loading activity/ : /Loading submissions/,
      }),
    ).toBeDisabled();

    // When
    await page.clock.fastForward(15_000);

    // Then
    const error =
      panel === "activity"
        ? page
            .getByRole("alert")
            .filter({ hasText: "Use Refresh problem activity to retry" })
        : page
            .getByRole("region", { name: "Your contest submissions" })
            .getByRole("alert");
    await expect(error).toContainText("The request timed out. Please try again.");
    const retry = page.getByRole("button", {
      name: panel === "activity" ? "Refresh problem activity" : "Retry submissions",
    });
    await expect(retry).toBeEnabled();

    // When
    stalled = false;
    await retry.click();

    // Then
    await expect(error).toHaveCount(0);
    if (panel === "activity")
      await expect(page.getByText("Solved", { exact: true })).toBeVisible();
    else
      await expect(
        page
          .getByRole("region", { name: "Your contest submissions" })
          .getByRole("listitem"),
      ).not.toHaveCount(0);
    expect(requests.length).toBeGreaterThanOrEqual(2);
    for (const url of requests)
      expect(url.searchParams.get("tournamentId")).toBe("shared-cup");
  });
}

for (const [status, label] of [
  ["ready", "Activate match"],
  ["replay_required", "Schedule replay"],
] as const) {
  test(`review: ${label} follows the server window during Judge settlement`, async ({
    page,
    context,
    baseURL,
  }) => {
    // Given
    await context.addCookies([
      { name: "review-role", value: "organizer", url: baseURL! },
    ]);
    const board = createSingleEliminationFixture(2);
    board.tournament.ownerId = reviewOrganizer.id;
    board.bracket!.slots[0].status = status;
    if (status === "replay_required") {
      board.bracket!.slots[0].matchId = "previous-match";
      board.fixtures[0].matchId = "previous-match";
      board.fixtures[0].status = "cancelled";
    }
    let polls = 0;
    await page.route("**/api/tournaments/tournament-id", (route) => {
      polls++;
      return route.fulfill({ json: board });
    });
    await page.clock.install({ time: new Date("2000-01-01T00:00:00Z") });

    // When
    await page.goto("/tournaments/tournament-id");

    // Then
    await expect(page.getByRole("button", { name: label })).toBeEnabled();

    // When
    board.bracket!.schedulingOpen = false;
    await page.clock.fastForward(5000);

    // Then
    await expect(page.getByRole("button", { name: label })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Tournament bracket" })).toBeVisible();
    expect(board.tournament.status).toBe("running");
    expect(board.bracket!.slots[0].status).toBe(status);
    expect(polls).toBeGreaterThanOrEqual(2);

    // When
    delete board.bracket!.schedulingOpen;
    await Promise.all([
      page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === "/api/tournaments/tournament-id" &&
          response.ok(),
      ),
      page.clock.fastForward(5000),
    ]);

    // Then
    await expect(page.getByRole("button", { name: label })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Tournament bracket" })).toBeVisible();
    expect(polls).toBeGreaterThanOrEqual(3);
  });
}
