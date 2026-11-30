import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext } from "@playwright/test";
import {
  createPublishedTournamentFixture,
  createTournamentBoardFixture,
  createTournamentStandingFixture,
} from "../src/test/fixtures/tournament";

test("contest results distinguish a new participant from a rated participant and retain Backend ranks", async ({
  page,
}) => {
  const board = createTournamentBoardFixture({
    tournament: createPublishedTournamentFixture({
      id: "rating-fixture",
      status: "completed",
    }),
    standings: [
      createTournamentStandingFixture({ username: "new_player", rank: 3 }),
      createTournamentStandingFixture({
        userId: "rated-id",
        username: "rated_player",
        rank: 7,
        contestRatingBefore: 1000,
        contestRatingAfter: 1016,
      }),
    ],
  });
  await page.route("**/api/tournaments/rating-fixture", (route) =>
    route.fulfill({ json: board }),
  );
  await page.goto("/tournaments/rating-fixture");
  const newPlayer = page.getByRole("row").filter({ hasText: "new_player" });
  await expect(newPlayer.getByText("No rating change available")).toBeVisible();
  await expect(newPlayer.getByText("#3", { exact: true })).toBeVisible();
  const ratedPlayer = page.getByRole("row").filter({ hasText: "rated_player" });
  await expect(ratedPlayer.getByText("#7", { exact: true })).toBeVisible();
  await expect(ratedPlayer.getByText("1,000 → 1,016", { exact: true })).toBeVisible();
  await expect(ratedPlayer.getByText("(+16)", { exact: true })).toBeVisible();
});

test("Compose applies contest rating independently of the profile's duel rating", async ({
  page,
  browser,
  baseURL,
}) => {
  const api = process.env.PLAYWRIGHT_COMPOSE_API_URL;
  const email = process.env.PLAYWRIGHT_TOURNAMENT_ORGANIZER_EMAIL;
  const password = process.env.PLAYWRIGHT_TOURNAMENT_ORGANIZER_PASSWORD;
  test.skip(
    !api || !email || !password,
    "Set the local Compose API URL and tournament organizer credentials",
  );
  test.setTimeout(180_000);
  const apiURL = new URL(api!);
  expect(["localhost", "127.0.0.1"]).toContain(apiURL.hostname);
  expect(new URL(baseURL!).hostname).toBe(apiURL.hostname);
  const contexts: BrowserContext[] = [];
  const suffix = randomUUID().slice(0, 8);
  const number = new Intl.NumberFormat("en-US");
  const signed = new Intl.NumberFormat("en-US", { signDisplay: "always" });
  try {
    expect(
      (
        await page.request.post(`${api}/auth/sign-in`, { data: { email, password } })
      ).ok(),
    ).toBe(true);
    async function participant(prefix: string) {
      const context = await browser.newContext({ baseURL });
      contexts.push(context);
      const username = `${prefix}_${suffix}`;
      const response = await context.request.post(`${api}/auth/sign-up`, {
        data: {
          username,
          email: `${username}@example.com`,
          password: `Contest-${randomUUID()}!42`,
        },
      });
      expect(response.status()).toBe(201);
      const { user } = await response.json();
      return { context, page: await context.newPage(), user, username };
    }
    const winner = await participant("winner");
    const loser = await participant("loser");
    const beforeProfileResponse = await winner.context.request.get(
      `${api}/users/${winner.username}`,
    );
    expect(beforeProfileResponse.ok()).toBe(true);
    const { profile: beforeProfile } = await beforeProfileResponse.json();
    const title = `Contest Rating Cup ${suffix}`;
    const draftResponse = await page.request.post(`${api}/api/organizer/tournaments`, {
      data: {
        title,
        slug: `contest-rating-${suffix}`,
        description: "Separate contest and duel rating verification.",
      },
    });
    expect(draftResponse.ok()).toBe(true);
    const { tournament: draft } = await draftResponse.json();
    const statusURL = `${api}/api/organizer/tournaments/${draft.id}/status`;
    const boardURL = `${api}/api/tournaments/${draft.id}`;
    expect(
      (
        await page.request.post(statusURL, {
          data: {
            status: "published",
            taskSlug: "mirror-log",
            expectedConfigVersion: draft.configVersion,
          },
        })
      ).ok(),
    ).toBe(true);
    for (const actor of [winner, loser])
      expect((await actor.context.request.post(`${boardURL}/join`)).ok()).toBe(true);
    await winner.page.goto(`/tournaments/${draft.id}`);
    const winnerRow = winner.page.getByRole("row").filter({ hasText: winner.username });
    await expect(winnerRow.getByText("No rating change available")).toBeVisible();
    const publishedBoard = await (await page.request.get(boardURL)).json();
    expect(
      (
        await page.request.post(statusURL, {
          data: {
            status: "running",
            expectedConfigVersion: publishedBoard.tournament.configVersion,
          },
        })
      ).ok(),
    ).toBe(true);
    const runningBoard = await (await page.request.get(boardURL)).json();
    const activated = await page.request.post(
      `${api}/api/organizer/tournaments/${draft.id}/fixtures/${runningBoard.fixtures[0].id}`,
    );
    expect(activated.ok()).toBe(true);
    const { matchId } = await activated.json();
    expect(
      (await winner.context.request.post(`${api}/api/matches/${matchId}/start`)).ok(),
    ).toBe(true);
    const started = await loser.context.request.post(
      `${api}/api/matches/${matchId}/start`,
    );
    expect(started.ok()).toBe(true);
    expect((await started.json()).status).toBe("running");
    expect(
      (await loser.context.request.post(`${api}/api/matches/${matchId}/surrender`)).ok(),
    ).toBe(true);
    expect(
      (
        await page.request.post(statusURL, {
          data: {
            status: "completed",
            expectedConfigVersion: runningBoard.tournament.configVersion,
          },
        })
      ).ok(),
    ).toBe(true);
    const completed = await (await page.request.get(boardURL)).json();

    const standing = completed.standings.find(
      (entry: { userId: string }) => entry.userId === winner.user.id,
    );

    const loserStanding = completed.standings.find(
      (entry: { userId: string }) => entry.userId === loser.user.id,
    );

    expect(standing).toMatchObject({
      played: 1,
      wins: 1,
      points: 3,
      contestRatingBefore: 1000,
      contestRatingAfter: 1016,
    });

    expect(loserStanding).toMatchObject({
      played: 1,
      wins: 0,
      points: 0,
      contestRatingBefore: 1000,
      contestRatingAfter: 984,
    });

    expect(standing.contestRatingAfter).not.toBe(beforeProfile.stats.eloRating);
    const transition = `${number.format(standing.contestRatingBefore)} → ${number.format(standing.contestRatingAfter)}`;
    const change = `(${signed.format(standing.contestRatingAfter - standing.contestRatingBefore)})`;
    await winner.page.getByRole("button", { name: "Refresh results" }).click();
    await expect(winnerRow.getByText(transition, { exact: true })).toBeVisible();
    await expect(winnerRow.getByText(change, { exact: true })).toBeVisible();
    await expect(winnerRow.getByText(`#${standing.rank}`, { exact: true })).toBeVisible();
    await winner.page.goto("/tournaments");
    const history = winner.page.getByRole("region", {
      name: "Your participation history",
    });
    await expect(history.getByRole("link", { name: title, exact: true })).toBeVisible();
    await expect(history.getByText(transition, { exact: true })).toBeVisible();
    await expect(history.getByText(change, { exact: true })).toBeVisible();
    const afterProfileResponse = await winner.context.request.get(
      `${api}/users/${winner.username}`,
    );
    expect(afterProfileResponse.ok()).toBe(true);
    const { profile: afterProfile } = await afterProfileResponse.json();
    expect(afterProfile.stats.eloRating).toBe(beforeProfile.stats.eloRating);
    await winner.page.goto(`/u/${winner.username}`);
    const duelCard = winner.page.locator("article").filter({ hasText: "Duel rating" });
    await expect(duelCard).toContainText(number.format(afterProfile.stats.eloRating));
    await expect(
      winner.page.getByRole("heading", { name: "Duel rating history" }),
    ).toBeVisible();
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
