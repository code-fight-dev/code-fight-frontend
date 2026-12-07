import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { TournamentBoard } from "../src/entities/tournament";
import { disableSpeculativePrefetch } from "./fixtures/compose-navigation";

const api = process.env.PLAYWRIGHT_COMPOSE_API_URL;
const email = process.env.PLAYWRIGHT_TOURNAMENT_ORGANIZER_EMAIL;
const password = process.env.PLAYWRIGHT_TOURNAMENT_ORGANIZER_PASSWORD;
test.skip(
  !api || !email || !password || process.env.PLAYWRIGHT_TOURNAMENT_POLISH_UI !== "1",
  "Uses local Compose and dedicated organizer credentials",
);
test.use({ locale: "en-US", timezoneId: "America/New_York" });
test.setTimeout(180_000);

async function login(page: Page) {
  await disableSpeculativePrefetch(page.context());
  expect(["localhost", "127.0.0.1"]).toContain(new URL(api!).hostname);
  const response = await page.request.post(`${api}/auth/sign-in`, {
    data: { email, password },
  });
  expect(response.ok()).toBe(true);
  return (await response.json()).user as { id: string; username: string };
}

async function captureReplay(page: Page, matchId: string, phase: string) {
  await page.route("**/*", (route) =>
    route.request().headers()["next-router-prefetch"] ? route.abort() : route.fallback(),
  );
  const directory = resolve(`test-results/tournament-polish/${phase}`);
  await mkdir(directory, { recursive: true });
  await page.addInitScript(() => {
    const theme =
      /(?:^|; )codefight.theme=([^;]+)/.exec(document.cookie)?.[1] ?? "default";
    localStorage.setItem(
      "codefight.preferences",
      JSON.stringify({ theme, motion: "disabled" }),
    );
  });
  const sizes = {
    desktop: { width: 1440, height: 900 },
    laptop: { width: 1280, height: 800 },
    tablet: { width: 1024, height: 768 },
    mobile: { width: 390, height: 844 },
  };
  for (const theme of ["default", "light"])
    for (const [size, viewport] of Object.entries(sizes)) {
      await page.context().addCookies([
        { name: "codefight.theme", value: theme, url: new URL(page.url()).origin },
        { name: "codefight.motion", value: "disabled", url: new URL(page.url()).origin },
      ]);
      await page.setViewportSize(viewport);
      if (size === "desktop") {
        const response = await page.goto(`/arena/replay/${encodeURIComponent(matchId)}`);
        // The audit baseline can fail the first cold SSR import of Monaco.
        if (phase === "before" && response?.status() === 500) await page.reload();
        else expect(response?.status()).toBe(200);
      }
      await expect(page.getByText("Replay", { exact: true })).toBeVisible();
      await expect(page.locator(".monaco-editor").first()).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.getByRole("slider").first().focus();
      await page.keyboard.press("End");
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await page.mouse.move(0, 0);
      const png = await page.screenshot({
        path: resolve(directory, `replay-${size}-${theme}-viewport.png`),
        animations: "disabled",
      });
      expect(png.readUInt32BE(16)).toBe(viewport.width);
      expect(png.readUInt32BE(20)).toBe(viewport.height);
      if (size === "desktop" || size === "mobile")
        await page.screenshot({
          path: resolve(directory, `replay-${size}-${theme}-full.png`),
          fullPage: true,
          animations: "disabled",
        });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      ).toBe(true);
      await new Promise((resolve) => setTimeout(resolve, 5_000));
    }
}

test("real round-robin readiness, Judge verdict, server result and participant-only replay", async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  // Given
  expect(new URL(baseURL!).hostname).toBe(new URL(api!).hostname);
  const owner = await login(page);
  const first = await browser.newContext({ baseURL });
  const firstPage = await first.newPage();
  let firstUser: { id: string; username: string };
  const partner = await browser.newContext({ baseURL });
  const outsider = await browser.newContext({ baseURL });
  const suffix = randomUUID().slice(0, 8);
  try {
    for (const [context, name] of [
      [first, "first"],
      [partner, "opponent"],
      [outsider, "visitor"],
    ] as const) {
      await disableSpeculativePrefetch(context);
      const actorEmail = `polish_${name}_${suffix}@example.com`;

      // When
      const signed = await context.request.post(`${api}/auth/sign-up`, {
        data: {
          username: `polish_${name}_${suffix}`,
          email: actorEmail,
          password: `Polish-${randomUUID()}!42`,
        },
      });

      // Then
      expect(signed.status()).toBe(201);

      // When
      if (name === "first") {
        firstUser = (await signed.json()).user;
      }
    }
    const created = await page.request.post(`${api}/api/organizer/tournaments`, {
      data: {
        title: `UI Polish League ${suffix}`,
        slug: `polish-league-${suffix}`,
        description: "Local round-robin, Judge and replay verification.",
      },
    });

    // Then
    expect(created.ok()).toBe(true);
    const draft = (await created.json()).tournament;

    // When
    await page.goto("/organizer/tournaments");
    await page.getByRole("button", { name: new RegExp(draft.title) }).click();
    await page.getByLabel("Tournament challenge").selectOption("mirror-log");
    const publication = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/organizer/tournaments/${draft.id}/status`) &&
        response.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Publish and open registration", exact: true })
      .click();

    // Then
    expect((await publication).ok()).toBe(true);
    const boardURL = `${api}/api/tournaments/${draft.id}`;
    expect((await first.request.post(`${boardURL}/join`)).ok()).toBe(true);
    expect((await partner.request.post(`${boardURL}/join`)).ok()).toBe(true);

    // When
    await page.goto(`/tournaments/${draft.id}`);
    await page
      .getByRole("button", { name: "Close registration and start", exact: true })
      .click();

    // Then
    await expect(
      page.getByRole("button", { name: "Activate match", exact: true }),
    ).toBeVisible();

    // When
    const activation = page.waitForResponse(
      (response) =>
        response.url().includes(`/api/organizer/tournaments/${draft.id}/fixtures/`) &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Activate match", exact: true }).click();

    // Then
    expect((await activation).ok()).toBe(true);
    const board: TournamentBoard = await (await page.request.get(boardURL)).json();
    const matchId = board.fixtures[0].matchId!;
    expect((await partner.request.post(`${api}/api/matches/${matchId}/start`)).ok()).toBe(
      true,
    );

    // When
    await firstPage.goto(`/tournaments/${draft.id}`);
    await firstPage
      .getByRole("button", { name: "Confirm readiness", exact: true })
      .click();
    await firstPage.getByRole("link", { name: "Open match", exact: true }).click();

    // Then
    await expect(firstPage.locator(".monaco-editor").first()).toBeVisible();
    const task = (await (await page.request.get(`${api}/api/tasks/mirror-log`)).json())
      .task;
    const submission = await first.request.post(
      `${api}/api/matches/${matchId}/submissions`,
      {
        data: {
          language: "javascript",
          language_version: task.languageVersions.javascript,
          source_code:
            'function Solve(log) { const value = String(log).toLowerCase().replace(/[^a-z0-9]/g, ""); return value === [...value].reverse().join(""); }',
        },
      },
    );
    expect(submission.status()).toBe(201);
    const submissionId = (await submission.json()).id;
    await expect
      .poll(
        async () =>
          (
            await (
              await first.request.get(`${api}/api/submissions/${submissionId}`)
            ).json()
          ).verdict,
        { timeout: 60_000, intervals: [1_000] },
      )
      .toBe("accepted");

    // When
    await page.goto(`/tournaments/${draft.id}`);

    // Then
    await expect(
      page.getByRole("button", { name: "Finalize tournament", exact: true }),
    ).toBeEnabled({ timeout: 15_000 });
    await expect(
      page.getByRole("link", { name: "View replay", exact: true }),
    ).toHaveCount(0);

    // When
    await page.getByRole("button", { name: "Finalize tournament", exact: true }).click();
    await firstPage.goto(`/tournaments/${draft.id}`);

    // Then
    await expect(
      firstPage.getByRole("link", { name: "View replay", exact: true }),
    ).toBeVisible();
    const final: TournamentBoard = await (await page.request.get(boardURL)).json();
    const result = final.standings.find((entry) => entry.userId === firstUser!.id)!;
    const row = page.getByRole("row").filter({ hasText: firstUser!.username });
    await expect(row.getByText(`#${result.rank}`, { exact: true })).toBeVisible();
    expect(
      (await outsider.request.get(`${api}/api/matches/${matchId}/replay`)).status(),
    ).toBe(403);
    const history = await (
      await outsider.request.get(`${api}/api/tournaments/history?limit=20`)
    ).json();
    expect(
      history.items.some(
        (entry: { tournamentId: string }) => entry.tournamentId === draft.id,
      ),
    ).toBe(false);
    const summary = await (await first.request.get(`${api}/api/practice/summary`)).json();
    expect(summary.totals).toEqual({ submissions: 0, attemptedTasks: 0, solvedTasks: 0 });

    // When
    await firstPage.getByRole("link", { name: "View replay", exact: true }).click();

    // Then
    await expect(firstPage.getByText("Replay", { exact: true })).toBeVisible();
    await expect(firstPage.locator(".monaco-editor").first()).toBeVisible();
    await firstPage.screenshot({
      path: testInfo.outputPath("round-robin-replay.png"),
      fullPage: true,
    });
    await mkdir("test-results/tournament-polish", { recursive: true });
    await writeFile(
      "test-results/tournament-polish/integration-round-robin.json",
      JSON.stringify(
        {
          tournamentId: draft.id,
          matchId,
          submissionId,
          verdict: "accepted",
          result,
          outsiderReplayStatus: 403,
          unrelatedHistoryExcludesTournament: true,
          practiceTotals: summary.totals,
        },
        null,
        2,
      ),
    );
    expect(owner.id).not.toBe(firstUser!.id);
  } finally {
    await first.close();
    await partner.close();
    await outsider.close();
  }
});

test("authorized replay screenshots", async ({ page }) => {
  // Given
  const matchId = process.env.PLAYWRIGHT_POLISH_REPLAY_MATCH_ID;
  test.skip(
    !matchId,
    "Set a completed match ID belonging to the dedicated organizer account",
  );
  const replayLogin = await page.request.post(`${api}/auth/sign-in`, {
    data: {
      email: process.env.PLAYWRIGHT_POLISH_REPLAY_EMAIL ?? email,
      password: process.env.PLAYWRIGHT_POLISH_REPLAY_PASSWORD ?? password,
    },
  });
  expect(replayLogin.ok()).toBe(true);
  await page.route("**/*", (route) =>
    route.request().headers()["next-router-prefetch"] ? route.abort() : route.fallback(),
  );

  // When
  await page.goto("/tournaments");

  // Then
  await captureReplay(page, matchId!, process.env.TOURNAMENT_POLISH_CAPTURE ?? "after");
});
