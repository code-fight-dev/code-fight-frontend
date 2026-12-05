import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { createSingleEliminationFixture } from "../src/test/fixtures/tournament";
import type { TournamentBoard } from "../src/entities/tournament";
import { disableSpeculativePrefetch } from "./fixtures/compose-navigation";

for (const [players, count] of [
  [2, 1],
  [3, 3],
  [5, 7],
  [8, 7],
  [16, 15],
]) {
  test(`bracket for ${players} participants keeps server connections on desktop and fits mobile`, async ({
    page,
  }, testInfo) => {
    // Given
    const board = createSingleEliminationFixture(players);
    if (players === 8) {
      [board.bracket!.slots[0].nextSlotSide, board.bracket!.slots[1].nextSlotSide] = [
        2, 1,
      ];
      board.bracket!.slots.reverse();
    }
    await page.route("**/auth/me", (route) => route.fulfill({ status: 401, json: {} }));
    await page.route("**/api/tournaments/tournament-id", (route) =>
      route.fulfill({ json: board }),
    );

    // When
    await page.goto("/tournaments/tournament-id");
    const bracket = page.getByRole("region", { name: "Tournament bracket", exact: true });

    // Then
    await expect(bracket.getByRole("article")).toHaveCount(count);
    await expect(bracket.locator("svg[data-bracket-connections] path")).toHaveCount(
      count - 1,
    );
    for (const slot of board.bracket!.slots.filter((slot) => slot.nextSlotId)) {
      const path = bracket.locator(`path[data-from-slot="${slot.id}"]`);
      await expect(path).toHaveAttribute("data-to-slot", slot.nextSlotId!);
      await expect(path).toHaveAttribute("data-to-side", String(slot.nextSlotSide));
      await expect(path).not.toHaveAttribute("d", /NaN/);
    }
    await page.screenshot({
      path: testInfo.outputPath(`bracket-${players}-desktop.png`),
      fullPage: true,
    });

    // When
    await page.setViewportSize({ width: 375, height: 812 });

    // Then
    await expect(bracket.getByRole("article")).toHaveCount(
      board.bracket!.slots.filter((slot) => slot.round === 1).length,
    );

    // When
    await page.getByLabel("Round", { exact: true }).selectOption({ label: "Final" });

    // Then
    await expect(bracket.getByRole("article")).toHaveCount(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(`bracket-${players}-mobile.png`),
      fullPage: true,
    });
  });
}

test("Judge settlement keeps polling through the deadline, recovers from errors and closes without a champion", async ({
  page,
}) => {
  // Given
  const board = createSingleEliminationFixture(2);
  board.tournament.endsAt = new Date(Date.now() - 60_000).toISOString();
  board.bracket!.slots[0].status = "running";
  let failure = true;
  let requests = 0;
  await page.route("**/auth/me", (route) => route.fulfill({ status: 401, json: {} }));
  await page.route("**/api/tournaments/tournament-id", (route) => {
    requests++;
    return route.fulfill(
      failure
        ? { status: 503, json: { error: "Temporarily unavailable" } }
        : { json: board },
    );
  });
  await page.clock.setFixedTime(new Date("2099-01-01T00:00:00Z"));

  // When
  await page.goto("/tournaments/tournament-id");
  const alert = page.getByRole("alert").filter({ hasText: "Temporarily unavailable" });

  // Then
  await expect(alert).toBeVisible();

  // When
  failure = false;
  await page.getByRole("button", { name: "Try again" }).click();

  // Then
  await expect(page.getByText(/up to 30 minutes/)).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(1);

  // When
  failure = true;

  // Then
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("article")).toHaveCount(1);

  // When
  failure = false;
  await page.getByRole("button", { name: "Refresh results" }).click();

  // Then
  await expect(alert).toHaveCount(0);
  expect(requests).toBeGreaterThanOrEqual(4);

  // When
  board.tournament.status = "completed";
  board.bracket!.slots[0].status = "closed";

  // Then
  await expect(page.getByText("Tournament completed without a champion.")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText("Closed without a winner")).toBeVisible();
});

const api = process.env.PLAYWRIGHT_COMPOSE_API_URL;
const organizerEmail = process.env.PLAYWRIGHT_TOURNAMENT_ORGANIZER_EMAIL;
const organizerPassword = process.env.PLAYWRIGHT_TOURNAMENT_ORGANIZER_PASSWORD;
const callbackToken = process.env.PLAYWRIGHT_JUDGE_CALLBACK_TOKEN;
const phaseTimeout = 60_000;

function localInput(iso: string) {
  const value = new Date(iso);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}T${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`;
}

async function loginOrganizer(page: Page, baseURL: string | undefined) {
  await disableSpeculativePrefetch(page.context());
  expect(["localhost", "127.0.0.1"]).toContain(new URL(api!).hostname);
  expect(new URL(baseURL!).hostname).toBe(new URL(api!).hostname);
  page.setDefaultTimeout(phaseTimeout);
  expect(
    (
      await page.request.post(`${api}/auth/sign-in`, {
        data: { email: organizerEmail, password: organizerPassword },
      })
    ).ok(),
  ).toBe(true);
}

async function createParticipant(context: BrowserContext, prefix: string) {
  await disableSpeculativePrefetch(context);
  const username = `${prefix}_${randomUUID().slice(0, 8)}`;
  const response = await context.request.post(`${api}/auth/sign-up`, {
    data: {
      username,
      email: `${username}@example.com`,
      password: `Bracket-${randomUUID()}!42`,
    },
  });
  expect(response.status()).toBe(201);
  const { user } = await response.json();
  const page = await context.newPage();
  page.setDefaultTimeout(phaseTimeout);
  return { context, page, user: user as { id: string; username: string } };
}

test("Compose and Judge: publish, register, bye, cancel, draw replay, advance, champion and history", async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  // Given
  test.skip(
    !api || !organizerEmail || !organizerPassword || !callbackToken,
    "Set local Compose API, dedicated organizer credentials and Judge callback token",
  );
  test.setTimeout(600_000);
  await loginOrganizer(page, baseURL);
  const contexts: BrowserContext[] = [];
  const suffix = randomUUID().slice(0, 8);
  try {
    const actors: Awaited<ReturnType<typeof createParticipant>>[] = [];
    for (let index = 0; index < 3; index++) {
      const context = await browser.newContext({ baseURL });
      contexts.push(context);
      actors.push(await createParticipant(context, `bracket${index}`));
    }
    const unrelatedContext = await browser.newContext({ baseURL });
    contexts.push(unrelatedContext);
    const unrelated = await createParticipant(unrelatedContext, "bracket_other");
    const created = await page.request.post(`${api}/api/organizer/tournaments`, {
      data: {
        title: `Bracket Cup ${suffix}`,
        slug: `bracket-${suffix}`,
        description: "Local single-elimination verification.",
      },
    });
    expect(created.ok()).toBe(true);
    const { tournament: draft } = await created.json();
    const boardURL = `${api}/api/tournaments/${draft.id}`;

    const board = async (): Promise<TournamentBoard> => {
      const response = await page.request.get(boardURL);
      expect(response.ok()).toBe(true);
      return response.json();
    };

    // When
    await page.goto("/organizer/tournaments");
    await page.getByRole("button", { name: new RegExp(`Bracket Cup ${suffix}`) }).click();
    await page.getByLabel("Tournament format").selectOption("single_elimination");
    await page.getByLabel("Tournament challenge").selectOption("mirror-log");
    const now = Math.floor(Date.now() / 1000) * 1000;
    const schedule = {
      registrationClosesAt: new Date(now + 90_000).toISOString(),
      startsAt: new Date(now + 105_000).toISOString(),
      endsAt: new Date(now + 465_000).toISOString(),
    };
    for (const [label, field] of [
      ["Registration closes", "registrationClosesAt"],
      ["Scheduled start", "startsAt"],
      ["Scheduled end", "endsAt"],
    ] as const)
      await page.getByLabel(label, { exact: true }).fill(localInput(schedule[field]));
    const publication = page.waitForResponse(
      (response) =>
        response.url() === `${api}/api/organizer/tournaments/${draft.id}/status` &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Publish and open registration" }).click();
    const published = await publication;

    // Then
    expect(published.ok()).toBe(true);
    expect(published.request().postDataJSON()).toEqual({
      status: "published",
      format: "single_elimination",
      taskSlug: "mirror-log",
      expectedConfigVersion: draft.configVersion,
      ...schedule,
    });
    expect((await board()).bracket!.slots).toEqual([]);
    // Register before loading workspaces so CI compilation cannot consume the registration window.
    for (const actor of actors)
      expect((await actor.context.request.post(`${boardURL}/join`)).ok()).toBe(true);

    // When
    await actors[0].page.goto(`/tournaments/${draft.id}`);

    // Then
    await expect(actors[0].page.getByText("Registered", { exact: true })).toBeVisible({
      timeout: phaseTimeout,
    });
    await expect(
      actors[0].page.getByText("The bracket will appear after the scheduled start."),
    ).toBeVisible();
    await expect
      .poll(async () => (await board()).tournament.status, {
        timeout: 150_000,
        intervals: [1000],
      })
      .toBe("running");
    const drawn = await board();
    expect(drawn.bracket!.slots).toHaveLength(3);
    expect(drawn.bracket!.slots.filter((slot) => slot.status === "bye")).toHaveLength(1);
    const semi = drawn.bracket!.slots.find((slot) => slot.status === "ready")!;
    expect(semi.nextSlotId).toBe(
      drawn.bracket!.slots.find((slot) => slot.round === 2)!.id,
    );
    expect((await unrelated.context.request.post(`${boardURL}/join`)).status()).toBe(409);

    // When
    await page.getByRole("button", { name: "Refresh results" }).click();
    const semiCard = page.getByRole("article", {
      name: `Round ${semi.round}, match ${semi.position}`,
      exact: true,
    });
    await semiCard.getByRole("button", { name: "Activate match" }).click();

    // Then
    await expect
      .poll(
        async () =>
          (await board()).bracket!.slots.find((slot) => slot.id === semi.id)!.status,
        { timeout: phaseTimeout },
      )
      .toBe("pending");
    const first = actors.find((actor) => actor.user.id === semi.player1Id)!;
    const second = actors.find((actor) => actor.user.id === semi.player2Id)!;
    const pending = (await board()).bracket!.slots.find((slot) => slot.id === semi.id)!;
    expect(
      (
        await first.context.request.post(`${api}/api/matches/${pending.matchId}/cancel`)
      ).ok(),
    ).toBe(true);

    // When
    await page.getByRole("button", { name: "Refresh results" }).click();

    // Then
    await expect(semiCard.getByText("Replay required")).toBeVisible({
      timeout: phaseTimeout,
    });

    // When
    await semiCard.getByRole("button", { name: "Schedule replay" }).click();
    async function startFixture(slotId: string) {
      await expect
        .poll(
          async () =>
            (await board()).bracket!.slots.find((item) => item.id === slotId)!.status,
          { timeout: phaseTimeout },
        )
        .toBe("pending");
      const slot = (await board()).bracket!.slots.find((item) => item.id === slotId)!;
      expect(slot.matchId).toBeTruthy();
      for (const id of [slot.player1Id, slot.player2Id]) {
        const actor = actors.find((item) => item.user.id === id)!;
        if (actor.page.url().endsWith(`/tournaments/${draft.id}`))
          await actor.page.getByRole("button", { name: "Refresh results" }).click();
        else await actor.page.goto(`/tournaments/${draft.id}`);
        const card = actor.page.getByRole("article", {
          name: `Round ${slot.round}, match ${slot.position}`,
          exact: true,
        });
        const readiness = actor.page.waitForResponse(
          (response) =>
            response.url() === `${api}/api/matches/${slot.matchId}/start` &&
            response.request().method() === "POST",
        );
        await card.getByRole("button", { name: "Confirm readiness" }).click();
        expect((await readiness).ok()).toBe(true);
        await expect(card.getByRole("link", { name: "Open match" })).toHaveAttribute(
          "href",
          `/arena/match/${slot.matchId}`,
        );
      }
      return slot;
    }
    const drawnMatch = await startFixture(semi.id);
    // Deliver a draw through the existing authenticated internal callback to exercise persisted replay state.
    const draw = await page.request.post(
      `${api}/internal/matches/${drawnMatch.matchId}/finish`,
      {
        headers: { "X-Judge-Token": callbackToken! },
        data: { winner_id: null, result_type: "draw", winning_reason: "draw" },
      },
    );

    // Then
    expect(draw.ok()).toBe(true);

    // When
    await page.getByRole("button", { name: "Refresh results" }).click();

    // Then
    await expect(semiCard.getByText("Replay required")).toBeVisible({
      timeout: phaseTimeout,
    });

    // When
    await semiCard.getByRole("button", { name: "Schedule replay" }).click();
    const replay = await startFixture(semi.id);

    // Then
    expect(replay.matchId).not.toBe(drawnMatch.matchId);
    const task = (
      await (await first.context.request.get(`${api}/api/tasks/mirror-log`)).json()
    ).task;
    const solution = `function Solve(log) { const value = String(log).toLowerCase().replace(/[^a-z0-9]/g, ""); return value === [...value].reverse().join(""); }`;
    const submitted = await first.context.request.post(
      `${api}/api/matches/${replay.matchId}/submissions`,
      {
        data: {
          language: "javascript",
          language_version: task.languageVersions.javascript,
          source_code: solution,
        },
      },
    );
    expect(submitted.status()).toBe(201);
    const submission = await submitted.json();
    await expect
      .poll(
        async () =>
          (
            await (
              await first.context.request.get(`${api}/api/submissions/${submission.id}`)
            ).json()
          ).verdict,
        { timeout: phaseTimeout },
      )
      .toBe("accepted");
    const current = (await board()).bracket!.slots.find((slot) => slot.id === semi.id)!;
    if (!current.winnerId)
      expect(
        (
          await second.context.request.post(
            `${api}/api/matches/${replay.matchId}/surrender`,
          )
        ).ok(),
      ).toBe(true);
    await expect
      .poll(
        async () =>
          (await board()).bracket!.slots.find((slot) => slot.round === 2)!.status,
        { timeout: phaseTimeout, intervals: [1000] },
      )
      .toBe("ready");
    const final = (await board()).bracket!.slots.find((slot) => slot.round === 2)!;

    // When
    await page.getByRole("button", { name: "Refresh results" }).click();
    await page
      .getByRole("article", { name: "Round 2, match 1", exact: true })
      .getByRole("button", { name: "Activate match" })
      .click();
    const finalMatch = await startFixture(final.id);
    const finalist = actors.find((actor) => actor.user.id === finalMatch.player1Id)!;
    await finalist.page
      .getByRole("article", { name: "Round 2, match 1", exact: true })
      .getByRole("link", { name: "Open match" })
      .click();

    // Then
    await expect(finalist.page).toHaveURL(
      new RegExp(`/arena/match/${finalMatch.matchId}$`),
    );
    await expect(finalist.page.locator(".monaco-editor")).toBeVisible({
      timeout: 90_000,
    });
    const opponent = actors.find((actor) => actor.user.id === finalMatch.player2Id)!;
    expect(
      (
        await opponent.context.request.post(
          `${api}/api/matches/${finalMatch.matchId}/surrender`,
        )
      ).ok(),
    ).toBe(true);
    await expect
      .poll(async () => (await board()).tournament.status, {
        timeout: phaseTimeout,
        intervals: [1000],
      })
      .toBe("completed");
    const completed = await board();
    expect(completed.bracket!.championId).toBe(finalist.user.id);
    const score = completed.standings.find((entry) => entry.userId === finalist.user.id)!;
    expect(score.rank).toBe(1);
    expect(typeof score.contestRatingAfter).toBe("number");

    // When
    await finalist.page.goto(`/tournaments/${draft.id}`);
    const replayLink = finalist.page
      .getByRole("link", { name: "View replay", exact: true })
      .first();

    // Then
    await expect(replayLink).toBeVisible({ timeout: phaseTimeout });
    const replayHref = (await replayLink.getAttribute("href"))!;
    const replayMatchId = replayHref.split("/").at(-1)!;
    expect(
      (
        await unrelated.context.request.get(`${api}/api/matches/${replayMatchId}/replay`)
      ).status(),
    ).toBe(403);

    // When
    await replayLink.click();

    // Then
    await expect(finalist.page.getByText("Replay", { exact: true })).toBeVisible();
    await expect(finalist.page.locator(".monaco-editor").first()).toBeVisible({
      timeout: phaseTimeout,
    });
    await finalist.page.screenshot({
      path: testInfo.outputPath("real-participant-replay.png"),
      fullPage: true,
    });

    // When
    await page.getByRole("button", { name: "Refresh results" }).click();

    // Then
    await expect(page.getByRole("status")).toContainText(finalist.user.username, {
      timeout: phaseTimeout,
    });
    await expect(
      page
        .getByRole("row")
        .filter({ hasText: finalist.user.username })
        .getByText("#1", { exact: true }),
    ).toBeVisible();
    const history = await (
      await finalist.context.request.get(`${api}/api/tournaments/history?limit=20`)
    ).json();
    expect(
      history.items.find(
        (item: { tournamentId: string }) => item.tournamentId === draft.id,
      ),
    ).toMatchObject({
      rank: score.rank,
      contestRatingBefore: score.contestRatingBefore,
      contestRatingAfter: score.contestRatingAfter,
    });

    // When
    await finalist.page.goto("/tournaments");
    const historyCard = finalist.page
      .getByRole("region", { name: "Your participation history" })
      .getByRole("listitem")
      .filter({ hasText: `Bracket Cup ${suffix}` });

    // Then
    await expect(historyCard.getByText("#1", { exact: true })).toBeVisible({
      timeout: phaseTimeout,
    });
    const unrelatedHistory = await (
      await unrelated.context.request.get(`${api}/api/tournaments/history?limit=20`)
    ).json();
    expect(
      unrelatedHistory.items.some(
        (item: { tournamentId: string }) => item.tournamentId === draft.id,
      ),
    ).toBe(false);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test("Compose: zero or one participant and an undecided final complete without a champion", async ({
  page,
  browser,
  baseURL,
}) => {
  // Given
  test.skip(
    !api || !organizerEmail || !organizerPassword,
    "Set local Compose API and dedicated organizer credentials",
  );
  test.setTimeout(240_000);
  await loginOrganizer(page, baseURL);
  const contexts: BrowserContext[] = [];
  try {
    const actors: Awaited<ReturnType<typeof createParticipant>>[] = [];
    for (let index = 0; index < 2; index++) {
      const context = await browser.newContext({ baseURL });
      contexts.push(context);
      actors.push(await createParticipant(context, `empty${index}`));
    }
    const ids: string[] = [];
    for (const count of [0, 1, 2]) {
      const suffix = randomUUID().slice(0, 8);
      const created = await page.request.post(`${api}/api/organizer/tournaments`, {
        data: {
          title: `No champion ${suffix}`,
          slug: `no-champion-${suffix}`,
          description: "Local deadline verification.",
        },
      });
      expect(created.ok()).toBe(true);
      const { tournament } = await created.json();
      ids.push(tournament.id);
      const now = Date.now();

      // When
      const published = await page.request.post(
        `${api}/api/organizer/tournaments/${tournament.id}/status`,
        {
          data: {
            status: "published",
            format: "single_elimination",
            expectedConfigVersion: tournament.configVersion,
            taskSlug: "mirror-log",
            registrationClosesAt: new Date(now + 60_000).toISOString(),
            startsAt: new Date(now + 65_000).toISOString(),
            endsAt: new Date(now + 95_000).toISOString(),
          },
        },
      );

      // Then
      expect(published.ok()).toBe(true);
      for (const actor of actors.slice(0, count))
        expect(
          (
            await actor.context.request.post(
              `${api}/api/tournaments/${tournament.id}/join`,
            )
          ).ok(),
        ).toBe(true);
    }
    for (const [count, id] of ids.entries()) {
      await expect
        .poll(
          async () =>
            (await (await page.request.get(`${api}/api/tournaments/${id}`)).json())
              .tournament.status,
          { timeout: 150_000, intervals: [1000] },
        )
        .toBe("completed");
      const result = await (
        await page.request.get(`${api}/api/tournaments/${id}`)
      ).json();
      expect(result.bracket.championId).toBeNull();
      expect(result.bracket.slots).toHaveLength(count < 2 ? 0 : 1);
      expect(
        result.standings.every(
          (entry: { contestRatingAfter: number | null }) =>
            entry.contestRatingAfter === null,
        ),
      ).toBe(true);

      // When
      await page.goto(`/tournaments/${id}`);

      // Then
      await expect(
        page.getByText("Tournament completed without a champion."),
      ).toBeVisible({ timeout: phaseTimeout });
      if (count === 2)
        await expect(page.getByText("Closed without a winner")).toBeVisible();
    }
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
