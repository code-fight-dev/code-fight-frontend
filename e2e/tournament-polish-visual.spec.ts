import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { Viewer } from "../src/entities/viewer";
import { tournamentPolishFixtures } from "./fixtures/tournament-polish";
import { expectBracketGeometry } from "./fixtures/bracket-geometry";

const phase = process.env.TOURNAMENT_POLISH_CAPTURE;
const organizerEmail = process.env.PLAYWRIGHT_TOURNAMENT_ORGANIZER_EMAIL;
const organizerPassword = process.env.PLAYWRIGHT_TOURNAMENT_ORGANIZER_PASSWORD;
const mockSSR = process.env.PLAYWRIGHT_TOURNAMENT_POLISH_MOCK_SSR === "1";
const api = process.env.PLAYWRIGHT_COMPOSE_API_URL;
test.skip(
  !["before", "after"].includes(phase ?? "") ||
    !api ||
    !organizerEmail ||
    !organizerPassword,
  "Opt-in before/after capture on the Compose Frontend",
);
test.use({ locale: "en-US", timezoneId: "America/New_York" });
test.setTimeout(60_000);
// Real /auth/me permits 15 requests per minute per Frontend IP.
test.afterEach(async () => {
  if (!mockSSR) await new Promise((resolve) => setTimeout(resolve, 9_000));
});
let cookies: Awaited<
  ReturnType<import("@playwright/test").APIRequestContext["storageState"]>
>["cookies"];
let viewer: Viewer;
test.beforeAll(async ({ request }) => {
  const response = await request.post(`${api}/auth/sign-in`, {
    data: { email: organizerEmail, password: organizerPassword },
  });
  expect(response.ok()).toBe(true);
  viewer = (await response.json()).user;
  cookies = (await request.storageState()).cookies;
});

const sizes = {
  desktop: { width: 1440, height: 900 },
  laptop: { width: 1280, height: 800 },
  tablet: { width: 1024, height: 768 },
  mobile: { width: 390, height: 844 },
};
const scenes = {
  hub: "/tournaments",
  upcoming: "/tournaments/upcoming-cup",
  shared: "/tournaments/shared-cup/problems/task-1",
  standings: "/tournaments/shared-cup#standings",
  bracket: "/tournaments/tournament-id",
  completed: "/tournaments/completed-cup",
  history: "/tournaments#participation-history-title",
  submissions: "/tournaments/shared-cup/problems/task-1",
};
for (const theme of ["default", "light"] as const)
  for (const [size, viewport] of Object.entries(sizes))
    for (const [scene, href] of Object.entries(scenes)) {
      test(`${phase} ${scene} ${size} ${theme}`, async ({ page, context, baseURL }) => {
        // Given
        const fixtures = tournamentPolishFixtures(viewer);
        await page.setViewportSize(viewport);
        // Avoid speculative route requests consuming the real API's auth rate limit
        // while collecting many independent viewport cases in a short time.
        await page.route("**/*", (route) => {
          const headers = route.request().headers();
          return headers["next-router-prefetch"] || headers.purpose === "prefetch"
            ? route.abort()
            : route.fallback();
        });
        const directory = resolve(`test-results/tournament-polish/${phase}`);
        await mkdir(directory, { recursive: true });
        await context.addCookies([
          ...cookies,
          ...(mockSSR
            ? [{ name: "review-role", value: "organizer", url: baseURL! }]
            : []),
          { name: "codefight.theme", value: theme, url: baseURL! },
          { name: "codefight.motion", value: "disabled", url: baseURL! },
        ]);
        await page.addInitScript(
          (theme) =>
            localStorage.setItem(
              "codefight.preferences",
              JSON.stringify({ theme, motion: "disabled" }),
            ),
          theme,
        );
        await page.clock.setFixedTime(new Date("2026-12-05T17:02:00Z"));
        if (mockSSR)
          await page.route("**/auth/me", (route) =>
            route.fulfill({ json: { user: viewer } }),
          );
        await page.route("**/api/tournaments", (route) =>
          route.fulfill({ json: { items: fixtures.catalog } }),
        );
        await page.route("**/api/tournaments/history?*", (route) =>
          route.fulfill({ json: fixtures.history }),
        );
        await page.route(/\/api\/tournaments\/[^/?]+$/, (route) => {
          const id = new URL(route.request().url()).pathname.split("/").at(-1)!;
          return route.fulfill({ json: fixtures.boards[id] });
        });
        await page.route(
          (url) => url.pathname === "/api/tasks/id/task-1",
          (route) => route.fulfill({ json: { task: fixtures.challenge } }),
        );
        await page.route(
          (url) => url.pathname === "/api/tasks/id/task-2",
          (route) =>
            route.fulfill({
              json: {
                task: {
                  ...fixtures.challenge,
                  taskId: "task-2",
                  slug: "signal-stabilizer",
                  title: "Signal Stabilizer",
                  submissionHistory: [
                    {
                      ...fixtures.submissions[0],
                      id: "polish-pending",
                      taskId: "task-2",
                      status: "queued",
                      verdict: undefined,
                      passedTests: 0,
                      totalTests: 0,
                      score: 0,
                      runTimeMs: undefined,
                      peakMemoryKb: undefined,
                    },
                  ],
                },
              },
            }),
        );

        // When
        const response = await page.goto(href);

        // Then
        expect(response?.status()).toBe(200);
        await expect(
          page.getByRole("button", { name: /^Notifications/ }).first(),
        ).toBeAttached();
        await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();

        // When
        if (scene === "hub" || scene === "history") {
          await expect(
            page
              .getByRole("link", { name: fixtures.catalog[0].title, exact: true })
              .first(),
          ).toBeVisible();
          if (scene === "hub")
            await expect(
              page.getByRole("group", { name: "Competition category" }),
            ).toHaveCount(phase === "after" ? 1 : 0);
        } else if (scene === "shared" || scene === "submissions") {
          await expect(
            page.getByRole("button", { name: "Submit to contest", exact: true }),
          ).toBeVisible();
          if (scene === "submissions")
            await page.getByRole("button", { name: "Submissions", exact: true }).click();
          else
            await expect(page.locator(".monaco-editor").first()).toBeVisible({
              timeout: 30_000,
            });
          if (scene === "submissions" && phase === "after") {
            await page
              .getByRole("button", { name: "View solution", exact: true })
              .first()
              .click();
            await expect(
              page.getByRole("region", { name: "Read-only solution source" }),
            ).toBeVisible();
          }
        } else
          await expect(
            page.getByRole("button", { name: "Refresh results" }),
          ).toBeVisible();

        // Then
        if (scene === "bracket") await expectBracketGeometry(page, 15);
        await page.evaluate(() => document.fonts.ready);
        await page.addStyleTag({
          content: "nextjs-portal { display: none !important; }",
        });

        // When
        if (scene === "history")
          await page
            .getByRole("region", { name: "Your participation history" })
            .evaluate((node) =>
              window.scrollTo({
                top: node.getBoundingClientRect().top + scrollY - 110,
                behavior: "instant",
              }),
            );
        if (scene === "standings")
          await page
            .getByRole("heading", { name: "Standings", exact: true })
            .scrollIntoViewIfNeeded();
        await page.mouse.move(0, 0);
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        const name = `${scene}-${size}-${theme}`;
        const viewportPng = await page.screenshot({
          path: resolve(directory, `${name}-viewport.png`),
          animations: "disabled",
          caret: "hide",
        });

        // Then
        expect(viewportPng.readUInt32BE(16)).toBe(viewport.width);
        expect(viewportPng.readUInt32BE(20)).toBe(viewport.height);

        // When
        if (size === "desktop" || size === "mobile")
          await page.screenshot({
            path: resolve(directory, `${name}-full.png`),
            fullPage: true,
            animations: "disabled",
            caret: "hide",
          });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        );
        await writeFile(
          resolve(directory, `${name}.json`),
          JSON.stringify({ href, viewport, theme, overflow, stage: phase }),
        );

        // Then
        expect(overflow).toBe(false);
      });
    }

test("real Compose pages and background across the first viewport", async ({
  page,
  context,
  baseURL,
  request,
}) => {
  // Given
  test.skip(
    mockSSR,
    "Real pages are verified separately with the actual Backend SSR URL",
  );
  test.setTimeout(120_000);
  const directory = resolve(`test-results/tournament-polish/${phase}/real-compose`);
  await mkdir(directory, { recursive: true });
  await context.addCookies(cookies);
  await page.route("**/*", (route) =>
    route.request().headers()["next-router-prefetch"] ? route.abort() : route.fallback(),
  );
  await page.addInitScript(() => {
    const theme =
      /(?:^|; )codefight.theme=([^;]+)/.exec(document.cookie)?.[1] ?? "default";
    localStorage.setItem(
      "codefight.preferences",
      JSON.stringify({ theme, motion: "disabled" }),
    );
  });
  await page.setViewportSize(sizes.desktop);
  const catalog = await (await request.get(`${api}/api/tournaments`)).json();
  expect(catalog.items.length).toBeGreaterThan(0);
  for (const theme of ["default", "light"]) {
    await context.addCookies([{ name: "codefight.theme", value: theme, url: baseURL! }]);

    // When
    await page.goto("/tournaments");

    // Then
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(
      page.getByRole("heading", { name: "Tournaments", exact: true }),
    ).toBeVisible();
    const categories = page.getByRole("group", { name: "Competition category" });
    const completed = catalog.items.find(
      (item: { status: string }) => item.status === "completed",
    );

    // When
    if (await categories.count())
      await categories.getByRole("button", { name: "Completed", exact: true }).click();

    // Then
    await expect(
      page
        .getByRole("link", {
          name: (phase === "after" ? completed : catalog.items[0]).title,
          exact: true,
        })
        .first(),
    ).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
    for (const top of [0, 700]) {
      // When
      await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), top);

      // Then
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(top);
      await page.screenshot({
        path: resolve(directory, `catalog-${theme}-scroll-${top}.png`),
        animations: "disabled",
      });
    }
    await writeFile(
      resolve(directory, `background-${theme}.json`),
      JSON.stringify(
        await page.locator("body").evaluate((body) => {
          const style = getComputedStyle(body);
          return {
            viewport: { width: innerWidth, height: innerHeight },
            scrollY,
            height: body.scrollHeight,
            background: style.background,
            attachment: style.backgroundAttachment,
            rootBackground: getComputedStyle(document.documentElement).background,
            surfaceBackground: getComputedStyle(document.querySelector("article") ?? body)
              .background,
          };
        }),
        null,
        2,
      ),
    );
    await page.screenshot({
      path: resolve(directory, `catalog-${theme}-full.png`),
      fullPage: true,
      animations: "disabled",
    });
  }
  for (const [scene, href] of [
    [
      "completed",
      `/tournaments/${catalog.items.find((item: { format: string }) => item.format === "single_elimination").id}`,
    ],
    ["organizer", "/organizer/tournaments"],
  ]) {
    // When
    await page.goto(href);

    // Then
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
    await page.screenshot({
      path: resolve(directory, `${scene}-desktop.png`),
      fullPage: true,
      animations: "disabled",
    });
  }
});
