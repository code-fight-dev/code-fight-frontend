import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { createSharedContestFixture } from "../src/test/fixtures/tournament";
import { formatContestPenalty } from "../src/entities/tournament";
import { disableSpeculativePrefetch } from "./fixtures/compose-navigation";

test("shared standings retain server scores and problem order on mobile", async ({
  page,
}) => {
  // Given
  await page.setViewportSize({ width: 375, height: 812 });
  const board = createSharedContestFixture();
  board.tournament.status = "completed";
  board.standings[0] = {
    ...board.standings[0],
    contestRatingBefore: 1500,
    contestRatingAfter: 1512,
  };
  await page.route("**/api/tournaments/tournament-id", (route) =>
    route.fulfill({ json: board }),
  );

  // When
  await page.goto("/tournaments/tournament-id");

  // Then
  await expect(page.getByText("Final contest results")).toBeVisible();
  await expect(page.getByRole("link", { name: /1\. Mirror Log/ })).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: "alice" });
  await expect(row.getByText("#3", { exact: true })).toBeVisible();
  await expect(row.getByText("20m 47s")).toBeAttached();
  await expect(row.getByText("(+12)")).toBeAttached();
  await expect(page.getByRole("columnheader", { name: "Wins" })).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
});

test("a guessed contest problem stays unavailable until the Backend exposes it", async ({
  page,
}) => {
  // Given
  const board = createSharedContestFixture({ problems: [] });
  board.tournament.status = "published";
  let taskRequests = 0;
  page.on("request", (request) => {
    if (request.url().includes("/api/tasks/id/")) taskRequests++;
  });
  await page.route("**/api/tournaments/tournament-id", (route) =>
    route.fulfill({ json: board }),
  );

  // When
  const response = await page.goto("/tournaments/tournament-id/problems/task-1");

  // Then
  expect(response?.status()).toBe(200);
  await expect(
    page.getByText("This problem is not available in the contest yet."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit to contest" })).toHaveCount(0);
  expect(taskRequests).toBe(0);
});

const REGISTRATION_WINDOW_MS = 90_000;
const START_DELAY_MS = 15_000;
const CONTEST_WINDOW_MS = 180_000;
const PHASE_TIMEOUT_MS = 45_000;

function localInput(iso: string) {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

async function editCode(page: Page, source: string) {
  const editor = page.getByLabel("Editor content", { exact: true });
  await expect(editor).toBeVisible({ timeout: 90_000 });
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText(source);
}

test("Compose and Judge: ordered publication, scoped submissions, deadline, final standings and history", async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  // Given
  const api = process.env.PLAYWRIGHT_COMPOSE_API_URL;
  const email = process.env.PLAYWRIGHT_TOURNAMENT_ORGANIZER_EMAIL;
  const password = process.env.PLAYWRIGHT_TOURNAMENT_ORGANIZER_PASSWORD;
  test.skip(
    !api || !email || !password,
    "Set local Compose API URL and dedicated organizer credentials",
  );
  test.setTimeout(600_000);
  page.setDefaultTimeout(PHASE_TIMEOUT_MS);
  expect(["localhost", "127.0.0.1"]).toContain(new URL(api!).hostname);
  expect(new URL(baseURL!).hostname).toBe(new URL(api!).hostname);
  const contexts: BrowserContext[] = [];
  await disableSpeculativePrefetch(page.context());
  const suffix = randomUUID().slice(0, 8);
  try {
    // When
    const login = await page.request.post(`${api}/auth/sign-in`, {
      data: { email, password },
    });

    // Then
    expect(login.ok()).toBe(true);
    async function participant(prefix: string) {
      const context = await browser.newContext({ baseURL });
      await disableSpeculativePrefetch(context);
      contexts.push(context);
      const username = `${prefix}_${suffix}`;
      const response = await context.request.post(`${api}/auth/sign-up`, {
        data: {
          username,
          email: `${username}@example.com`,
          password: `Shared-${randomUUID()}!42`,
        },
      });
      expect(response.status()).toBe(201);
      const { user } = await response.json();
      const actorPage = await context.newPage();
      actorPage.setDefaultTimeout(PHASE_TIMEOUT_MS);
      return { context, page: actorPage, user, username };
    }
    const first = await participant("pset_a");
    const second = await participant("pset_b");
    const unrelated = await participant("pset_other");

    // When
    await first.page.goto("/challenges/mirror-log");

    // Then
    await expect(first.page.locator(".monaco-editor")).toBeVisible({ timeout: 90_000 });
    const task = (await (await page.request.get(`${api}/api/tasks/mirror-log`)).json())
      .task;
    const title = `Shared Cup ${suffix}`;
    const draftResponse = await page.request.post(`${api}/api/organizer/tournaments`, {
      data: {
        title,
        slug: `shared-${suffix}`,
        description: "Local shared problem-set verification.",
      },
    });
    expect(draftResponse.ok()).toBe(true);
    const { tournament: draft } = await draftResponse.json();
    const boardURL = `${api}/api/tournaments/${draft.id}`;

    // When
    await page.goto("/organizer/tournaments");
    await page.getByRole("button", { name: new RegExp(title) }).click();
    await page.getByLabel("Tournament format").selectOption("shared_problem_set");
    for (const slug of ["signal-stabilizer", "mirror-log"]) {
      await page.getByLabel("Add a challenge").selectOption(slug);
      await page.getByRole("button", { name: "Add problem", exact: true }).click();
    }
    await page.getByRole("button", { name: "Move Mirror Log up" }).click();
    const schedule = await test.step(
      "publish and register before loading problem workspaces",
      async () => {
        // Given
        const now = Math.floor(Date.now() / 1000) * 1000;
        const schedule = {
          registrationClosesAt: new Date(now + REGISTRATION_WINDOW_MS).toISOString(),
          startsAt: new Date(now + REGISTRATION_WINDOW_MS + START_DELAY_MS).toISOString(),
          endsAt: new Date(
            now + REGISTRATION_WINDOW_MS + START_DELAY_MS + CONTEST_WINDOW_MS,
          ).toISOString(),
        };

        // When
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
          format: "shared_problem_set",
          taskSlugs: ["mirror-log", "signal-stabilizer"],
          expectedConfigVersion: draft.configVersion,
          ...schedule,
        });
        expect((await first.context.request.post(`${boardURL}/join`)).ok()).toBe(true);
        expect((await second.context.request.post(`${boardURL}/join`)).ok()).toBe(true);
        return schedule;
      },
      { timeout: PHASE_TIMEOUT_MS },
    );
    await first.page.goto(`/tournaments/${draft.id}`);

    // Then
    await expect(first.page.getByText("Registered", { exact: true })).toBeVisible({
      timeout: PHASE_TIMEOUT_MS,
    });
    await expect(
      first.page.getByText("Problems will appear after the scheduled start."),
    ).toBeVisible();
    expect((await (await first.context.request.get(boardURL)).json()).problems).toEqual(
      [],
    );
    const payload = {
      language: "javascript",
      language_version: task.languageVersions.javascript,
      source_code: "function Solve(log) { return false; }",
    };
    const endpoint = `${api}/api/tournaments/${draft.id}/problems/${task.taskId}/submissions`;
    expect((await first.context.request.post(endpoint, { data: payload })).status()).toBe(
      409,
    );
    await expect
      .poll(
        async () =>
          (await (await first.context.request.get(boardURL)).json()).tournament.status,
        {
          timeout: REGISTRATION_WINDOW_MS + START_DELAY_MS + PHASE_TIMEOUT_MS,
          intervals: [1_000],
        },
      )
      .toBe("running");
    const running = await (await first.context.request.get(boardURL)).json();
    expect(running.problems.map((problem: { slug: string }) => problem.slug)).toEqual([
      "mirror-log",
      "signal-stabilizer",
    ]);
    expect(
      (await unrelated.context.request.post(endpoint, { data: payload })).status(),
    ).toBe(403);

    // When
    await first.page.getByRole("button", { name: "Refresh results" }).click();
    await first.page.getByRole("link", { name: /1\. Mirror Log/ }).click();
    await first.page.getByLabel("Language", { exact: true }).click();
    await first.page.getByRole("option", { name: "JavaScript", exact: true }).click();
    let practicePosts = 0;
    first.page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        /\/api\/tasks\/[^/]+\/submissions$/.test(new URL(request.url()).pathname)
      )
        practicePosts++;
    });
    async function submit(source: string, verdict: string) {
      await editCode(first.page, source);
      const admission = first.page.waitForResponse(
        (response) =>
          response.url() === endpoint && response.request().method() === "POST",
      );
      await first.page.getByRole("button", { name: "Submit to contest" }).click();
      const response = await admission;
      expect(response.status()).toBe(201);
      const created = await response.json();
      expect(created.tournament_id).toBe(draft.id);
      await expect(
        first.page.locator("pre").filter({ hasText: `Verdict: ${verdict}` }),
      ).toBeVisible({ timeout: 60_000 });
      await expect(
        first.page.getByRole("button", { name: "Submit to contest" }),
      ).toBeEnabled({ timeout: 60_000 });
      return created.id;
    }
    await submit("function Solve(log) { return false; }", "Wrong Answer");
    await submit("function Solve( {", "Compile Error");
    const accepted = `function Solve(log) { const value = String(log).toLowerCase().replace(/[^a-z0-9]/g, ""); return value === [...value].reverse().join(""); }`;
    await submit(accepted, "Accepted");
    await submit(accepted, "Accepted");

    // Then
    expect(practicePosts).toBe(0);
    await editCode(first.page, accepted + "\n// retained contest draft");

    // When
    await first.page.getByRole("link", { name: /2\. Signal Stabilizer/ }).click();

    // Then
    await expect(
      first.page.getByRole("heading", { name: "Signal Stabilizer", exact: true }),
    ).toBeVisible();

    // When
    await first.page.getByRole("link", { name: /1\. Mirror Log/ }).click();

    // Then
    await expect(first.page.locator(".monaco-editor")).toContainText(
      "retained contest draft",
    );

    // When
    await first.page.getByRole("button", { name: "Submissions", exact: true }).click();

    // Then
    await expect(
      first.page.locator("article").filter({ hasText: /Verdict:\s*Accepted/ }),
    ).toHaveCount(2);

    // When
    await first.page
      .locator("article")
      .filter({ hasText: /Verdict:\s*Accepted/ })
      .first()
      .getByRole("button", { name: "View solution", exact: true })
      .click();

    // Then
    await expect(
      first.page.getByRole("region", { name: "Read-only solution source" }),
    ).toHaveText(accepted);
    const secondSubmission = await second.context.request.post(endpoint, {
      data: { ...payload, source_code: "function Solve(log) { return false; }" },
    });
    expect(secondSubmission.status()).toBe(201);
    const secondId = (await secondSubmission.json()).id;
    await expect
      .poll(
        async () =>
          (
            await (
              await second.context.request.get(`${api}/api/submissions/${secondId}`)
            ).json()
          ).verdict,
        { timeout: 60_000 },
      )
      .toBe("wrong_answer");
    expect(
      (await first.context.request.get(`${api}/api/submissions/${secondId}`)).status(),
    ).toBe(404);
    const live = await (await first.context.request.get(boardURL)).json();
    const firstScore = live.standings.find(
      (entry: { userId: string }) => entry.userId === first.user.id,
    );
    expect(firstScore).toMatchObject({ rank: 1, solved: 1, judgedSubmissions: 4 });
    expect(firstScore.penaltySeconds).toBeGreaterThanOrEqual(1200);
    const summary = await (
      await first.context.request.get(`${api}/api/practice/summary`)
    ).json();
    expect(summary.totals).toEqual({ submissions: 0, attemptedTasks: 0, solvedTasks: 0 });

    // When
    await first.page.setViewportSize({ width: 375, height: 812 });

    // Then
    expect(
      await first.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
    await first.page.screenshot({
      path: testInfo.outputPath("shared-contest-mobile.png"),
      fullPage: true,
    });
    await expect
      .poll(() => Date.now(), {
        timeout: CONTEST_WINDOW_MS + PHASE_TIMEOUT_MS,
        intervals: [1_000],
      })
      .toBeGreaterThan(Date.parse(schedule.endsAt));
    expect((await first.context.request.post(endpoint, { data: payload })).status()).toBe(
      409,
    );
    await expect(
      first.page.getByRole("button", { name: "Submit to contest" }),
    ).toBeDisabled({ timeout: PHASE_TIMEOUT_MS });
    await expect
      .poll(
        async () =>
          (await (await first.context.request.get(boardURL)).json()).tournament.status,
        { timeout: PHASE_TIMEOUT_MS, intervals: [1_000] },
      )
      .toBe("completed");
    const final = await (await first.context.request.get(boardURL)).json();
    const result = final.standings.find(
      (entry: { userId: string }) => entry.userId === first.user.id,
    );
    expect(result).toMatchObject({
      rank: firstScore.rank,
      solved: firstScore.solved,
      penaltySeconds: firstScore.penaltySeconds,
    });
    expect(typeof result.contestRatingBefore).toBe("number");
    expect(typeof result.contestRatingAfter).toBe("number");

    // When
    await first.page.goto(`/tournaments/${draft.id}`);
    const row = first.page.getByRole("row").filter({ hasText: first.username });

    // Then
    await expect(row.getByText("#1", { exact: true })).toBeVisible();
    await expect(
      row.getByText(formatContestPenalty(result.penaltySeconds)),
    ).toBeAttached();
    const historyPage = await (
      await first.context.request.get(`${api}/api/tournaments/history?limit=20`)
    ).json();
    const historyItem = historyPage.items.find(
      (item: { tournamentId: string }) => item.tournamentId === draft.id,
    );
    expect(historyItem).toMatchObject({
      rank: result.rank,
      solved: result.solved,
      penaltySeconds: result.penaltySeconds,
      contestRatingBefore: result.contestRatingBefore,
      contestRatingAfter: result.contestRatingAfter,
    });

    // When
    await first.page.goto("/tournaments");
    const history = first.page
      .getByRole("region", { name: "Your participation history" })
      .getByRole("listitem")
      .filter({ hasText: title });

    // Then
    await expect(history.getByText("#1", { exact: true })).toBeVisible();
    await expect(
      history.getByText(formatContestPenalty(result.penaltySeconds)),
    ).toBeVisible();
    await expect(history.getByText("Contest rating:")).toBeVisible();
    const othersHistory = await (
      await unrelated.context.request.get(`${api}/api/tournaments/history?limit=20`)
    ).json();
    expect(
      othersHistory.items.some(
        (item: { tournamentId: string }) => item.tournamentId === draft.id,
      ),
    ).toBe(false);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
