import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  createSharedContestFixture,
  createTournamentStandingFixture,
} from "../src/test/fixtures/tournament";
import { createSubmissionSummaryFixture } from "../src/test/features/challenge-execution/model/fixtures";
import { disableSpeculativePrefetch } from "./fixtures/compose-navigation";

const api = process.env.PLAYWRIGHT_COMPOSE_API_URL;
test.skip(!api, "Set PLAYWRIGHT_COMPOSE_API_URL to the local Compose Backend");
test.setTimeout(180_000);

async function signUp(page: Page, baseURL: string | undefined) {
  await disableSpeculativePrefetch(page.context());
  expect(["localhost", "127.0.0.1"]).toContain(new URL(api!).hostname);
  expect(new URL(baseURL!).hostname).toBe(new URL(api!).hostname);
  page.setDefaultTimeout(45_000);
  const username = `review_${randomUUID().slice(0, 8)}`;
  const response = await page.request.post(`${api}/auth/sign-up`, {
    data: {
      username,
      email: `${username}@example.com`,
      password: `Review-${randomUUID()}!42`,
    },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).user as { id: string; username: string };
}

async function mockContest(page: Page, user: { id: string; username: string }) {
  const taskResponse = await page.request.get(`${api}/api/tasks/mirror-log`);
  expect(taskResponse.ok()).toBe(true);
  const { task } = await taskResponse.json();
  const board = createSharedContestFixture({
    standings: [
      createTournamentStandingFixture({
        userId: user.id,
        username: user.username,
        solved: 0,
        penaltySeconds: 0,
        judgedSubmissions: 0,
      }),
    ],
    problems: [
      {
        taskId: task.taskId,
        slug: task.slug,
        title: task.title,
        difficulty: "easy",
        position: 1,
      },
    ],
  });
  await page.route("**/api/tournaments/tournament-id", (route) =>
    route.fulfill({ json: board }),
  );
  await page.route(
    (url) => url.pathname === `/api/tasks/id/${task.taskId}`,
    (route) => route.fulfill({ json: { task } }),
  );
  await page.route(
    `**/api/tournaments/tournament-id/problems/${task.taskId}/replay/**`,
    async (route) => {
      const body = route.request().postDataJSON();
      await route.fulfill({
        json: new URL(route.request().url()).pathname.endsWith("/session")
          ? {
              version: 2,
              started_at: new Date().toISOString(),
              elapsed_ms: 0,
              last_seq: 0,
              last_t_ms: 0,
              language: body.language,
              source_code: body.source_code,
            }
          : { last_seq: body.events?.at(-1)?.seq ?? body.seq ?? 0 },
      });
    },
  );
  return {
    task,
    board,
    endpoint: `${api}/api/tournaments/tournament-id/problems/${task.taskId}/submissions`,
    path: `/tournaments/tournament-id/problems/${task.taskId}`,
  };
}

async function editCode(page: Page, source: string) {
  const editor = page.getByRole("textbox", { name: /Editor content/ }).first();
  await expect(editor).toBeVisible({ timeout: 90_000 });
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText(source);
}

for (const failure of ["404", "offline"] as const) {
  test(`replay session ${failure} leaves contest editing and submission available`, async ({
    page,
    baseURL,
  }) => {
    // Given
    const user = await signUp(page, baseURL);
    const { task, endpoint, path } = await mockContest(page, user);
    await page.route("**/replay/session?expectedOwnerId=*", (route) =>
      failure === "offline"
        ? route.abort("internetdisconnected")
        : route.fulfill({ status: 404, json: { error: "Replay unavailable" } }),
    );
    let submittedSource = "";
    await page.route(endpoint, async (route) => {
      submittedSource = route.request().postDataJSON().source_code;
      await route.fulfill({
        status: 201,
        json: {
          id: "fail-open-submission",
          task_id: task.taskId,
          user_id: user.id,
          tournament_id: "tournament-id",
          language: "typescript",
          language_version: task.languageVersions.typescript,
          source_code: submittedSource,
          status: "finished",
          verdict: "accepted",
          passed_tests: 2,
          total_tests: 2,
          score: 100,
          created_at: "2026-12-01T18:30:00Z",
          updated_at: "2026-12-01T18:30:01Z",
        },
      });
    });
    // When
    await page.goto(path);
    await expect(
      page.getByText("Replay is unavailable. You can continue solving this problem."),
    ).toBeVisible();
    await editCode(page, "// editing remains available");
    await page.getByRole("button", { name: "Submit to contest", exact: true }).click();
    // Then
    await expect(
      page.locator("pre").filter({ hasText: "Verdict: Accepted" }),
    ).toBeVisible();
    expect(submittedSource).toBe("// editing remains available");
  });
}

for (const time of ["2099-01-01T00:00:00Z", "2000-01-01T00:00:00Z"]) {
  test(`an open contest permits retry after 409 with browser time ${time}`, async ({
    page,
    baseURL,
  }) => {
    const user = await signUp(page, baseURL);
    const { task, board, endpoint, path } = await mockContest(page, user);
    await page.clock.setFixedTime(new Date(time));
    let admissions = 0;
    await page.route(endpoint, (route) => {
      admissions++;
      return route.fulfill(
        admissions === 1
          ? { status: 409, json: { error: "contest submission window is closed" } }
          : {
              status: 201,
              json: {
                id: "review-submission",
                task_id: task.taskId,
                user_id: user.id,
                tournament_id: board.tournament.id,
                language: "javascript",
                language_version: task.languageVersions.javascript,
                source_code: "solution",
                status: "finished",
                verdict: "accepted",
                passed_tests: 2,
                total_tests: 2,
                score: 100,
                created_at: "2026-12-01T18:30:00Z",
                updated_at: "2026-12-01T18:30:01Z",
              },
            },
      );
    });
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("button", { name: "Submit to contest" })).toBeEnabled();
    await page.getByRole("button", { name: "Submit to contest" }).click();
    await expect(
      page.locator("pre").filter({ hasText: "contest submission window is closed" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Submit to contest" })).toBeEnabled();
    await page.getByRole("button", { name: "Submit to contest" }).click();
    await expect(
      page.locator("pre").filter({ hasText: "Verdict: Accepted" }),
    ).toBeVisible();
    expect(admissions).toBe(2);
  });
}

for (const loss of ["logout", "forbidden"] as const) {
  test(`polling recovers from a network failure and clears private history on ${loss}`, async ({
    page,
    baseURL,
  }) => {
    const user = await signUp(page, baseURL);
    const { task, path } = await mockContest(page, user);
    let unavailable = false;
    let forbidden = false;
    let anonymous = false;
    let taskRequests = 0;
    await page.route(
      (url) => url.pathname === `/api/tasks/id/${task.taskId}`,
      (route) => {
        taskRequests++;
        if (unavailable) return route.abort("failed");
        if (forbidden)
          return route.fulfill({ status: 403, json: { error: "Access revoked" } });
        return route.fulfill({
          json: {
            task: {
              ...task,
              submissionHistory: anonymous
                ? []
                : [
                    createSubmissionSummaryFixture({
                      id: "private-history",
                      tournamentId: "tournament-id",
                    }),
                  ],
            },
          },
        });
      },
    );
    expect((await page.goto(path))?.status()).toBe(200);
    await page.getByRole("button", { name: "Submissions", exact: true }).click();
    const history = page.locator("article").filter({ hasText: /Verdict:\s*Accepted/ });
    await expect(history).toHaveCount(1);
    unavailable = true;
    await expect(page.getByRole("button", { name: "Retry problem" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(history).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Submit to contest" })).toBeEnabled();
    unavailable = false;
    await page.getByRole("button", { name: "Retry problem" }).click();
    await expect(page.getByRole("button", { name: "Retry problem" })).toHaveCount(0);
    await expect(history).toHaveCount(1);
    expect(taskRequests).toBeGreaterThanOrEqual(3);
    if (loss === "logout") {
      expect((await page.request.post(`${api}/auth/sign-out`)).ok()).toBe(true);
      anonymous = true;
      expect(
        (await page.request.get(`${api}/api/tasks/id/${task.taskId}`)).status(),
      ).toBe(200);
    } else forbidden = true;
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "no longer has access to contest submissions" }),
    ).toBeVisible({
      timeout: 15_000,
    });
    await expect(history).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Submit to contest" })).toHaveCount(0);
  });
}

test("SSR Monaco regression: practice run/submit and arena editing/submit use their own endpoints", async ({
  page,
  browser,
  baseURL,
}) => {
  await signUp(page, baseURL);
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  const response = await page.goto("/challenges/mirror-log");
  expect(response?.status()).toBe(200);
  await page.getByLabel("Language", { exact: true }).click();
  await page.getByRole("option", { name: "JavaScript", exact: true }).click();
  const source = `function Solve(log) { const value = String(log).toLowerCase().replace(/[^a-z0-9]/g, ""); return value === [...value].reverse().join(""); }`;
  await editCode(page, source);
  const runResponse = page.waitForResponse(
    (value) =>
      value.request().method() === "POST" &&
      /\/api\/tasks\/[^/]+\/runs$/.test(new URL(value.url()).pathname),
  );
  await page.getByRole("button", { name: "Run Code", exact: true }).click();
  expect((await runResponse).status()).toBe(202);
  await expect(page.locator("pre").filter({ hasText: "Verdict: Accepted" })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByRole("button", { name: "Submit", exact: true })).toBeEnabled();
  const submissionResponse = page.waitForResponse(
    (value) =>
      value.request().method() === "POST" &&
      /\/api\/tasks\/[^/]+\/submissions$/.test(new URL(value.url()).pathname),
  );
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  const practiceResponse = await submissionResponse;
  expect(practiceResponse.status()).toBe(201);
  expect((await practiceResponse.json()).tournament_id).toBeUndefined();
  await expect(
    page.locator("pre").filter({ hasText: "Submit status: Finished" }),
  ).toContainText("Verdict: Accepted", { timeout: 60_000 });
  const opponentContext = await browser.newContext({ baseURL });
  let matchId: string | undefined;
  try {
    const opponent = await signUp(await opponentContext.newPage(), baseURL);
    const matchResponse = await page.request.post(`${api}/api/matches`, {
      data: { player2_id: opponent.id, is_rated: false },
    });
    expect(matchResponse.status()).toBe(201);
    const match = await matchResponse.json();
    matchId = match.id;
    expect((await page.request.post(`${api}/api/matches/${matchId}/start`)).ok()).toBe(
      true,
    );
    expect(
      (await opponentContext.request.post(`${api}/api/matches/${matchId}/start`)).ok(),
    ).toBe(true);
    expect((await page.goto(`/arena/match/${matchId}`))?.status()).toBe(200);
    await page.getByLabel("Match language", { exact: true }).click();
    await page.getByRole("option", { name: "JavaScript", exact: true }).click();
    await editCode(page, "function Solve( {");
    const duelResponse = page.waitForResponse(
      (value) =>
        value.request().method() === "POST" &&
        value.url() === `${api}/api/matches/${matchId}/submissions`,
    );
    await page.getByRole("button", { name: "Submit", exact: true }).click();
    expect((await duelResponse).status()).toBe(201);
    await expect(
      page.locator("pre").filter({ hasText: "Verdict: Compile Error" }),
    ).toBeVisible({ timeout: 60_000 });
    expect(failures).toEqual([]);
  } finally {
    if (matchId) await page.request.post(`${api}/api/matches/${matchId}/surrender`);
    await opponentContext.close();
  }
});
