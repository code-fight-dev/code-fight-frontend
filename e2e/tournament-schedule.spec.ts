import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext } from "@playwright/test";
import { createTournamentScenarios } from "../src/test/fixtures/tournament";
import { disableSpeculativePrefetch } from "./fixtures/compose-navigation";

test.use({ timezoneId: "America/Los_Angeles", locale: "en-US" });

const REGISTRATION_WINDOW_MS = 90_000;
const START_DELAY_MS = 60_000;
const ROUND_WINDOW_MS = 90_000;
const PHASE_TIMEOUT_MS = 45_000;
const BOARD_UPDATE_TIMEOUT_MS = 15_000;

test("tournament deadlines use the browser time zone, including the UTC date boundary", async ({
  page,
}) => {
  // Given
  const board = createTournamentScenarios().readyDeadlineElapsed;
  board.tournament.startsAt = "2026-12-01T02:00:00Z";
  board.fixtures[0].readyDeadlineAt = "2026-12-01T02:05:00Z";
  await page.route("**/api/tournaments/tournament-id", (route) =>
    route.fulfill({ json: board }),
  );

  // When
  await page.goto("/tournaments/tournament-id");

  // Then
  await expect(page.locator('time[datetime="2026-12-01T02:00:00Z"]')).toHaveText(
    /Nov 30, 2026.*06:00:00 PM GMT-08:00/,
  );
  await expect(page.locator('time[datetime="2026-12-01T02:05:00Z"]')).toHaveText(
    /Nov 30, 2026.*06:05:00 PM GMT-08:00/,
  );
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm readiness" })).toHaveCount(0);
});

function localInput(instant: string) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date(instant))
    .replace(" ", "T");
}

test("scheduled Compose tournament reconciles late actions and preserves participant-only history", async ({
  page,
  browser,
  baseURL,
}) => {
  // Given
  const api = process.env.PLAYWRIGHT_COMPOSE_API_URL;
  const email = process.env.PLAYWRIGHT_TOURNAMENT_ORGANIZER_EMAIL;
  const password = process.env.PLAYWRIGHT_TOURNAMENT_ORGANIZER_PASSWORD;
  test.skip(
    !api || !email || !password,
    "Set the local Compose API URL and tournament organizer credentials",
  );
  test.setTimeout(420_000);
  const apiURL = new URL(api!);
  expect(["localhost", "127.0.0.1"]).toContain(apiURL.hostname);
  expect(new URL(baseURL!).hostname).toBe(apiURL.hostname);

  const contexts: BrowserContext[] = [];
  await disableSpeculativePrefetch(page.context());
  const suffix = randomUUID().slice(0, 8);
  try {
    const login = await page.request.post(`${api}/auth/sign-in`, {
      data: { email, password },
    });
    expect(login.ok()).toBe(true);
    async function participant(name: string) {
      const context = await browser.newContext({
        baseURL,
        timezoneId: "America/Los_Angeles",
        locale: "en-US",
      });
      contexts.push(context);
      await disableSpeculativePrefetch(context);
      const registration = await context.request.post(`${api}/auth/sign-up`, {
        data: {
          username: `${name}_${suffix}`,
          email: `${name}_${suffix}@example.com`,
          password: `Tournament-${randomUUID()}!42`,
        },
      });
      expect(registration.status()).toBe(201);
      return { context, page: await context.newPage() };
    }
    const first = await participant("first");
    const second = await participant("second");
    const unrelated = await participant("late");
    const title = `Scheduled Cup ${suffix}`;

    // When
    const draftResponse = await page.request.post(`${api}/api/organizer/tournaments`, {
      data: {
        title,
        slug: `scheduled-${suffix}`,
        description: "Local schedule and history verification.",
      },
    });

    // Then
    expect(draftResponse.ok()).toBe(true);
    const { tournament: draft } = await draftResponse.json();
    const boardURL = `${api}/api/tournaments/${draft.id}`;

    // When
    await page.goto("/organizer/tournaments");
    await page.getByRole("button", { name: new RegExp(title) }).click();
    await page.getByLabel("Tournament challenge").selectOption("mirror-log");
    await page
      .getByRole("checkbox", { name: "Schedule automatic start and end" })
      .check();
    await page.request.get(`${baseURL}/tournaments/${draft.id}`);
    const schedule = await test.step(
      "publish and admit both players before loading their boards",
      async () => {
        // Given
        const now = Math.floor(Date.now() / 1000) * 1000;
        const schedule = {
          registrationClosesAt: new Date(now + REGISTRATION_WINDOW_MS).toISOString(),
          startsAt: new Date(now + REGISTRATION_WINDOW_MS + START_DELAY_MS).toISOString(),
          endsAt: new Date(
            now + REGISTRATION_WINDOW_MS + START_DELAY_MS + ROUND_WINDOW_MS,
          ).toISOString(),
        };
        for (const [label, field] of [
          ["Registration closes", "registrationClosesAt"],
          ["Scheduled start", "startsAt"],
          ["Scheduled end", "endsAt"],
        ] as const) {
          // When
          await page.getByLabel(label, { exact: true }).fill(localInput(schedule[field]));
        }
        const publishResponse = page.waitForResponse(
          (response) =>
            response.request().method() === "POST" &&
            response.url() === `${api}/api/organizer/tournaments/${draft.id}/status`,
          { timeout: PHASE_TIMEOUT_MS },
        );
        await page.getByRole("button", { name: "Publish and open registration" }).click();
        const published = await publishResponse;

        // Then
        expect(published.ok()).toBe(true);
        expect(published.request().postDataJSON()).toEqual({
          status: "published",
          taskSlug: "mirror-log",
          expectedConfigVersion: draft.configVersion,
          ...schedule,
        });
        const admissions = await Promise.all(
          [first, second].map(({ context }) =>
            context.request.post(`${boardURL}/join`, { timeout: PHASE_TIMEOUT_MS }),
          ),
        );
        for (const admission of admissions) expect(admission.ok()).toBe(true);
        return schedule;
      },
      { timeout: PHASE_TIMEOUT_MS },
    );

    // Then
    await expect(page).toHaveURL(`/tournaments/${draft.id}`);

    // Regression: a slow CI board load may exceed the former 15-second window.
    // Admissions have already completed, so this delay cannot close registration on them.

    // When
    await test.step(
      "preserve admission when opening the board is delayed by 20 seconds",
      async () => {
        // Given
        await new Promise((resolve) => setTimeout(resolve, 20_000));

        // When
        await first.page.goto(`/tournaments/${draft.id}`);

        // Then
        await expect(first.page.getByText("Registered", { exact: true })).toBeVisible();
      },
      { timeout: PHASE_TIMEOUT_MS },
    );
    await unrelated.page.goto(`/tournaments/${draft.id}`);

    // Then
    await expect(
      unrelated.page.getByRole("button", { name: "Join tournament" }),
    ).toBeVisible();
    await expect
      .poll(() => Date.now(), {
        timeout: REGISTRATION_WINDOW_MS + BOARD_UPDATE_TIMEOUT_MS,
        intervals: [1_000],
      })
      .toBeGreaterThan(Date.parse(schedule.registrationClosesAt) + 200);

    // When
    await test.step(
      "keep rejected registration disabled while the server still reports published",
      async () => {
        // Given
        const lateJoin = unrelated.page.waitForResponse(
          (response) => response.url() === `${boardURL}/join`,
        );
        const reconciled = unrelated.page.waitForResponse(
          (response) =>
            response.url() === boardURL && response.request().method() === "GET",
        );
        await unrelated.page.getByRole("button", { name: "Join tournament" }).click();

        expect((await lateJoin).status()).toBe(409);
        expect((await reconciled).ok()).toBe(true);
        await expect(unrelated.page.locator('p[role="alert"]')).toBeVisible();
        await expect(unrelated.page.getByText("Upcoming", { exact: true })).toBeVisible();
        await expect(
          unrelated.page.getByRole("button", { name: "Join tournament" }),
        ).toBeDisabled();

        // When
        const refreshed = unrelated.page.waitForResponse(
          (response) =>
            response.url() === boardURL && response.request().method() === "GET",
        );
        await unrelated.page.getByRole("button", { name: "Refresh results" }).click();

        // Then
        expect((await refreshed).ok()).toBe(true);
        await expect(
          unrelated.page.getByRole("button", { name: "Join tournament" }),
        ).toBeDisabled();
      },
      { timeout: PHASE_TIMEOUT_MS },
    );

    await page.bringToFront();

    // Then
    await expect(page.getByText("In progress", { exact: true }).first()).toBeVisible({
      timeout: START_DELAY_MS + BOARD_UPDATE_TIMEOUT_MS,
    });
    let stale = true;

    // When
    const fixture = await test.step(
      "activate and load the ready check before the round expires",
      async () => {
        // Given
        await page.getByRole("button", { name: "Activate match" }).click();

        await expect(page.getByText("Ready check", { exact: true })).toBeVisible();
        const pendingBoard = await (await page.request.get(boardURL)).json();
        const fixture = pendingBoard.fixtures[0];
        expect(fixture.readyDeadlineAt).toBeTruthy();

        // When
        await first.page.route(`**/api/tournaments/${draft.id}`, (route) =>
          stale ? route.fulfill({ json: pendingBoard }) : route.continue(),
        );
        await first.page.reload();

        // Then
        await expect(
          first.page.getByRole("button", { name: "Confirm readiness" }),
        ).toBeVisible();
        return fixture;
      },
      { timeout: PHASE_TIMEOUT_MS },
    );
    await page.bringToFront();

    // Then
    await expect(page.getByText("Completed", { exact: true })).toBeVisible({
      timeout: ROUND_WINDOW_MS + BOARD_UPDATE_TIMEOUT_MS,
    });
    await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();

    await first.page.bringToFront();
    first.page.on("request", (request) => {
      if (request.url().endsWith(`/matches/${fixture.matchId}/start`)) stale = false;
    });

    // When
    const lateReady = first.page.waitForResponse((response) =>
      response.url().endsWith(`/matches/${fixture.matchId}/start`),
    );
    await first.page.getByRole("button", { name: "Confirm readiness" }).click();

    // Then
    expect((await lateReady).status()).toBe(409);
    await expect(first.page.getByText("Cancelled", { exact: true })).toBeVisible();
    await expect(
      first.page.getByRole("button", { name: "Confirm readiness" }),
    ).toHaveCount(0);

    // When
    await first.page.goto("/tournaments");
    const history = first.page.getByRole("region", {
      name: "Your participation history",
    });

    // Then
    await expect(history.getByRole("link", { name: title, exact: true })).toBeVisible();

    // When
    await history.getByText("Schedule and participation dates", { exact: true }).click();

    // Then
    await expect(history.getByText("Completed:", { exact: true })).toBeVisible();
    const participation = await (
      await first.context.request.get(`${api}/api/tournaments/history?limit=20`)
    ).json();
    const historyEntry = participation.items.find(
      (item: { tournamentId: string }) => item.tournamentId === draft.id,
    );
    expect(historyEntry).toMatchObject({
      status: "completed",
      played: 0,
      wins: 0,
      draws: 0,
      points: 0,
    });
    for (const field of ["registrationClosesAt", "startsAt", "endsAt"] as const) {
      expect(Date.parse(historyEntry[field])).toBe(Date.parse(schedule[field]));
    }
    const otherHistory = await (
      await unrelated.context.request.get(`${api}/api/tournaments/history?limit=20`)
    ).json();
    expect(
      otherHistory.items.some(
        (item: { tournamentId: string }) => item.tournamentId === draft.id,
      ),
    ).toBe(false);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
