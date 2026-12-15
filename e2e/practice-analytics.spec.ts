import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  createPracticeSummaryFixture,
  createRepeatedPracticeFixture,
} from "../src/test/fixtures/practice";
import { disableSpeculativePrefetch, openAsPlayer } from "./fixtures/compose-navigation";

const api = process.env.PLAYWRIGHT_COMPOSE_API_URL;
test.skip(!api, "Set PLAYWRIGHT_COMPOSE_API_URL to the local Compose Backend");
test.setTimeout(180_000);

async function signUp(page: Page, baseURL: string | undefined, prefix: string) {
  expect(["localhost", "127.0.0.1"]).toContain(new URL(api!).hostname);
  expect(new URL(baseURL!).hostname).toBe(new URL(api!).hostname);
  const username = `${prefix}_${randomUUID().slice(0, 8)}`;
  const response = await page.request.post(`${api}/auth/sign-up`, {
    data: {
      username,
      email: `${username}@example.com`,
      password: `Practice-${randomUUID()}!42`,
    },
  });
  expect(response.status()).toBe(201);
  const { user } = await response.json();
  return { username, id: user.id as string };
}

function count(page: Page, label: string) {
  return page
    .locator("dl > div")
    .filter({ has: page.locator("dt", { hasText: label }) })
    .locator("dd");
}

test("Compose: an owner without attempts sees empty analytics; other viewers cannot request them", async ({
  page,
  browser,
  baseURL,
}) => {
  const owner = await signUp(page, baseURL, "practice_empty");
  await disableSpeculativePrefetch(page.context());
  await openAsPlayer(page, `/u/${owner.username}`, owner.username);
  await expect(
    page.getByRole("heading", { name: "Practice analytics", exact: true }),
  ).toBeVisible();
  await expect(count(page, "Solved tasks")).toHaveText("0");
  await expect(count(page, "Attempted tasks")).toHaveText("0");
  await page.getByRole("button", { name: "History", exact: true }).click();
  await expect(page.getByText("No practice submissions yet.")).toBeVisible();

  const guest = await browser.newContext({ baseURL });
  const other = await browser.newContext({ baseURL });
  try {
    for (const [context, signedIn] of [
      [guest, false],
      [other, true],
    ] as const) {
      const visitor = await context.newPage();
      await disableSpeculativePrefetch(context);
      const account = signedIn ? await signUp(visitor, baseURL, "practice_guest") : null;
      let analyticsRequests = 0;
      visitor.on("request", (request) => {
        if (new URL(request.url()).pathname.startsWith("/api/practice/"))
          analyticsRequests++;
      });
      const path = `/u/${owner.username}`;
      if (account) await openAsPlayer(visitor, path, account.username);
      else await visitor.goto(path);
      await expect(
        visitor.getByRole("heading", { name: owner.username, exact: true }),
      ).toBeVisible();
      await expect(
        visitor.getByRole("heading", { name: "Practice analytics", exact: true }),
      ).toHaveCount(0);
      await expect(visitor.getByText("Loading practice summary…")).toHaveCount(0);
      expect(analyticsRequests).toBe(0);
    }
    expect((await guest.request.get(`${api}/api/practice/summary`)).status()).toBe(401);
    expect((await guest.request.get(`${api}/api/practice/submissions`)).status()).toBe(
      401,
    );
  } finally {
    await guest.close();
    await other.close();
  }
});

test("a stale profile clears both panels when another tab switches accounts", async ({
  page,
  baseURL,
}) => {
  const owner = await signUp(page, baseURL, "practice_a");
  await disableSpeculativePrefetch(page.context());
  await page.route(
    "**/api/practice/summary",
    (route) => route.fulfill({ status: 503, json: { error: "Try again" } }),
    { times: 1 },
  );
  await openAsPlayer(page, `/u/${owner.username}`, owner.username);
  const retry = page.getByRole("button", { name: "Retry summary" });
  await expect(retry).toBeVisible();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await expect(page.getByText("No practice submissions yet.")).toBeVisible();

  const otherTab = await page.context().newPage();
  const other = await signUp(otherTab, baseURL, "practice_b");
  const response = page.waitForResponse((res) =>
    res.url().endsWith("/api/practice/summary"),
  );
  await retry.click();
  expect((await (await response).json()).ownerId).toBe(other.id);
  await expect(
    page.getByText("Practice analytics are unavailable for this session."),
  ).toBeVisible();
  await expect(page.getByText("No practice submissions yet.")).toHaveCount(0);
  await expect(page.getByText("Solved tasks", { exact: true })).toHaveCount(0);
});

test("Compose profile on mobile: authoritative totals, retry, cursor pages and long content", async ({
  page,
  baseURL,
}, testInfo) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const owner = await signUp(page, baseURL, "practice_mobile");
  const { summary, items } = createRepeatedPracticeFixture();
  const title =
    "A long practice task title that remains readable on a narrow phone screen";
  for (const item of items) item.taskTitle = title;
  summary.byCategory[0].key = "CategoryWithAVeryLongUnbrokenNameForMobileLayout";
  let summaryHealthy = false;
  let nextAttempts = 0;
  const cursors: (string | null)[] = [];
  let releaseSummary!: () => void;
  const summaryReady = new Promise<void>((resolve) => {
    releaseSummary = resolve;
  });
  await page.route("**/api/practice/summary", async (route) => {
    await summaryReady;
    await route.fulfill(
      !summaryHealthy
        ? { status: 503, json: { error: "Temporarily unavailable" } }
        : { json: { ...summary, ownerId: owner.id } },
    );
  });
  await page.route("**/api/practice/submissions?*", async (route) => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    cursors.push(cursor);
    if (!cursor)
      return route.fulfill({
        json: { ownerId: owner.id, items: items.slice(0, 2), nextCursor: "opaque-next" },
      });
    nextAttempts++;
    await route.fulfill(
      nextAttempts === 1
        ? { status: 503, json: { error: "Try later" } }
        : { json: { ownerId: owner.id, items: items.slice(2) } },
    );
  });
  await page.goto(`/u/${owner.username}`);
  await expect(page.getByText("Loading practice summary…")).toBeVisible();
  releaseSummary();
  await expect(page.getByRole("button", { name: "Retry summary" })).toBeVisible();
  summaryHealthy = true;
  await page.getByRole("button", { name: "Retry summary" }).click();
  await expect(count(page, "Solved tasks")).toHaveText("1");
  await expect(count(page, "Attempted tasks")).toHaveText("1");
  await expect(count(page, "Practice submissions")).toHaveText("3");
  await page.getByRole("button", { name: "Breakdown", exact: true }).click();
  await expect(page.getByText("1 accepted / 2 submissions")).toBeVisible();
  await page.getByRole("button", { name: "History", exact: true }).click();
  const history = page.getByRole("region", { name: "Practice submission history" });
  await expect(history.getByRole("link", { name: title })).toHaveCount(2);
  await page.getByRole("button", { name: "Load more submissions" }).click();
  await expect(history.getByRole("link", { name: title })).toHaveCount(2);
  await page.getByRole("button", { name: "Retry history" }).click();
  await expect(history.getByRole("link", { name: title })).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Load more submissions" })).toHaveCount(
    0,
  );
  expect(cursors).toContain(null);
  expect(cursors.filter((cursor) => cursor !== null)).toEqual([
    "opaque-next",
    "opaque-next",
  ]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);
  const link = history.getByRole("link", { name: title }).first();
  await link.scrollIntoViewIfNeeded();
  const bounds = await link.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(375);
  await page.screenshot({
    path: testInfo.outputPath("practice-mobile.png"),
    fullPage: true,
  });
});

test("Compose: repeated judged solutions stay one solved task, code runs and duel submissions are excluded", async ({
  page,
  browser,
  baseURL,
}) => {
  const owner = await signUp(page, baseURL, "practice_live");
  const taskResponse = await page.request.get(`${api}/api/tasks/mirror-log`);
  expect(taskResponse.ok()).toBe(true);
  const { task } = await taskResponse.json();
  const source = `function Solve(log) {
    const cleaned = String(log).toLowerCase().replace(/[^a-z0-9]/g, "");
    return cleaned === [...cleaned].reverse().join("");
  }`;
  const submissions: string[] = [];
  async function submit(
    url: string,
    language: string,
    sourceCode: string,
    version: string,
    verdict: string,
  ) {
    const created = await page.request.post(url, {
      data: { language, language_version: version, source_code: sourceCode },
    });
    expect(created.status()).toBe(201);
    const submission = await created.json();
    await expect
      .poll(
        async () => {
          const response = await page.request.get(
            `${api}/api/submissions/${submission.id}`,
          );
          expect(response.ok()).toBe(true);
          return (await response.json()).verdict;
        },
        { timeout: 60_000 },
      )
      .toBe(verdict);
    return submission.id as string;
  }
  for (const [language, code, verdict] of [
    ["javascript", source, "accepted"],
    ["javascript", "function Solve(log) { return false; }", "wrong_answer"],
    [
      "typescript",
      source.replace("function Solve(log)", "function Solve(log: string)"),
      "accepted",
    ],
  ])
    submissions.push(
      await submit(
        `${api}/api/tasks/${task.taskId}/submissions`,
        language,
        code,
        task.languageVersions[language],
        verdict,
      ),
    );

  const run = await page.request.post(`${api}/api/tasks/${task.taskId}/runs`, {
    data: {
      language: "javascript",
      language_version: task.languageVersions.javascript,
      source_code: source,
    },
  });
  expect(run.status()).toBe(202);
  const opponentContext = await browser.newContext({ baseURL });
  try {
    const opponentPage = await opponentContext.newPage();
    const opponent = await signUp(opponentPage, baseURL, "practice_other");
    const matchResponse = await page.request.post(`${api}/api/matches`, {
      data: { player2_id: opponent.id, is_rated: false },
    });
    expect(matchResponse.status()).toBe(201);
    const match = await matchResponse.json();
    expect((await page.request.post(`${api}/api/matches/${match.id}/start`)).ok()).toBe(
      true,
    );
    expect(
      (await opponentContext.request.post(`${api}/api/matches/${match.id}/start`)).ok(),
    ).toBe(true);
    const duelTask = (
      await (await page.request.get(`${api}/api/tasks/id/${match.task_id}`)).json()
    ).task;
    const duelId = await submit(
      `${api}/api/matches/${match.id}/submissions`,
      "javascript",
      "function Solve( {",
      duelTask.languageVersions.javascript,
      "compile_error",
    );
    expect(
      (await page.request.post(`${api}/api/matches/${match.id}/surrender`)).ok(),
    ).toBe(true);
    const summaryResponse = await page.request.get(`${api}/api/practice/summary`);
    expect(summaryResponse.ok()).toBe(true);
    const summary = await summaryResponse.json();
    expect(summary.totals).toEqual({ submissions: 3, attemptedTasks: 1, solvedTasks: 1 });
    const first = await (
      await page.request.get(`${api}/api/practice/submissions?limit=1`)
    ).json();
    expect(first.nextCursor).toBeTruthy();
    const second = await (
      await page.request.get(
        `${api}/api/practice/submissions?limit=1&cursor=${encodeURIComponent(first.nextCursor)}`,
      )
    ).json();
    expect(second.items[0].submissionId).not.toBe(first.items[0].submissionId);
    const all = await (await page.request.get(`${api}/api/practice/submissions`)).json();
    expect(
      all.items.map((item: { submissionId: string }) => item.submissionId).sort(),
    ).toEqual(submissions.sort());
    expect(
      all.items.map((item: { submissionId: string }) => item.submissionId),
    ).not.toContain(duelId);
    const unrelated = await (
      await opponentContext.request.get(`${api}/api/practice/summary?userId=${owner.id}`)
    ).json();
    expect(unrelated.totals).toEqual(createPracticeSummaryFixture().totals);
    expect(
      (
        await (
          await opponentContext.request.get(`${api}/api/practice/submissions`)
        ).json()
      ).items,
    ).toEqual([]);

    await page.goto(`/u/${owner.username}`);
    await expect(count(page, "Solved tasks")).toHaveText(
      String(summary.totals.solvedTasks),
    );
    await expect(count(page, "Attempted tasks")).toHaveText(
      String(summary.totals.attemptedTasks),
    );
    await expect(count(page, "Practice submissions")).toHaveText(
      String(summary.totals.submissions),
    );
    await page.getByRole("button", { name: "History", exact: true }).click();
    const history = page.getByRole("region", { name: "Practice submission history" });
    await expect(history.getByRole("link", { name: task.title })).toHaveCount(3);
    await expect(history.getByText("accepted", { exact: true })).toHaveCount(2);
    await expect(history.getByText("wrong answer", { exact: true })).toBeVisible();
  } finally {
    await opponentContext.close();
  }
});
