import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import type { Viewer } from "../src/entities/viewer";
import { createViewerFixture } from "../src/test/fixtures/viewer";
import { tournamentPolishFixtures } from "./fixtures/tournament-polish";
import { disableSpeculativePrefetch } from "./fixtures/compose-navigation";

async function mockTournaments(page: Page, viewer = createViewerFixture("viewer")) {
  const fixtures = tournamentPolishFixtures(viewer);
  await page.route("**/api/tournaments", (route) =>
    route.fulfill({ json: { items: fixtures.catalog } }),
  );
  await page.route("**/api/tournaments/history?*", (route) =>
    route.fulfill({ json: fixtures.history }),
  );
  await page.route(/\/api\/tournaments\/[^/?]+$/, (route) =>
    route.fulfill({
      json: fixtures.boards[new URL(route.request().url()).pathname.split("/").at(-1)!],
    }),
  );
  return fixtures;
}
test.beforeEach(async ({ context }) => disableSpeculativePrefetch(context));

for (const width of [390, 1440]) {
  test(`featured card and search leave equal space around the filters at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockTournaments(page);
    await page.goto("/tournaments");
    const card = page
      .getByRole("region", { name: "Featured tournament" })
      .getByRole("article");
    const categories = page.getByRole("group", { name: "Competition category" });
    const search = page.getByRole("searchbox").locator("..");
    await expect(card).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const [above, below] = await Promise.all([card.boundingBox(), search.boundingBox()]);
    const buttons = await categories.boundingBox();
    if (!above || !buttons || !below) throw new Error("Missing tournament controls");
    const gap = buttons.y - (above.y + above.height);
    expect(gap).toBeGreaterThanOrEqual(16);
    expect(gap).toBeCloseTo(below.y - (buttons.y + buttons.height), 0);
  });
}

test("featured tournament follows its category and is absent from completed results", async ({
  page,
}) => {
  // Given
  await mockTournaments(page);

  // When
  await page.goto("/tournaments");

  // Then
  await expect(page.getByRole("region", { name: "Featured tournament" })).toContainText(
    "Weekly Algorithms",
  );

  // When
  await page.getByRole("button", { name: "Completed", exact: true }).click();

  // Then
  await expect(page.getByRole("region", { name: "Featured tournament" })).toHaveCount(0);

  // When
  await page.getByRole("button", { name: "Upcoming", exact: true }).click();

  // Then
  await expect(page.getByRole("region", { name: "Featured tournament" })).toContainText(
    "Winter Code Cup · Open Registration",
  );
});

test("section highlighting follows anchors, scrolling and resizing, and preserves server penalty", async ({
  page,
}) => {
  // Given
  await mockTournaments(page);

  // When
  await page.goto("/tournaments/shared-cup#standings");
  const nav = page.getByRole("navigation", { name: "Tournament sections" });

  // Then
  await expect(nav.getByRole("link", { name: "Standings", exact: true })).toHaveAttribute(
    "aria-current",
    "location",
  );
  const navBounds = await nav.boundingBox();
  expect(navBounds!.y).toBeGreaterThanOrEqual(80);
  expect(navBounds!.y).toBeLessThan(160);
  const row = page.getByRole("row").filter({ hasText: "viewer" });
  await expect(row.getByText("21m 00s", { exact: true })).toBeVisible();

  // When
  await nav.getByRole("link", { name: "Overview", exact: true }).click();

  // Then
  await expect(nav.getByRole("link", { name: "Overview", exact: true })).toHaveAttribute(
    "aria-current",
    "location",
  );

  // When
  await page.evaluate(() =>
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }),
  );

  // Then
  await expect(nav.getByRole("link", { name: "Standings", exact: true })).toHaveAttribute(
    "aria-current",
    "location",
  );

  // When
  await page.setViewportSize({ width: 390, height: 844 });
  await nav.getByRole("link", { name: "Standings", exact: true }).click();

  // Then
  await expect(nav.getByRole("link", { name: "Standings", exact: true })).toHaveAttribute(
    "aria-current",
    "location",
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
});

test.describe("authenticated Compose final polish", () => {
  const api = process.env.PLAYWRIGHT_COMPOSE_API_URL;
  const email = process.env.PLAYWRIGHT_TOURNAMENT_ORGANIZER_EMAIL;
  const password = process.env.PLAYWRIGHT_TOURNAMENT_ORGANIZER_PASSWORD;
  const capture = process.env.PLAYWRIGHT_TOURNAMENT_POLISH_CAPTURE_FINAL === "1";
  const mockSSR = process.env.PLAYWRIGHT_TOURNAMENT_POLISH_MOCK_SSR === "1";
  test.skip(
    !api || !email || !password || process.env.PLAYWRIGHT_TOURNAMENT_POLISH_UI !== "1",
    "Uses configured Compose and dedicated local credentials",
  );
  test.setTimeout(90_000);

  test("loaded submissions expand without extra requests and access loss survives board polling", async ({
    page,
    context,
    baseURL,
  }) => {
    // Given
    const login = await context.request.post(`${api}/auth/sign-in`, {
      data: { email, password },
    });
    expect(login.ok()).toBe(true);
    const viewer: Viewer = (await login.json()).user;
    if (mockSSR) {
      await context.addCookies([
        { name: "review-role", value: "organizer", url: baseURL! },
      ]);
      await page.route("**/auth/me", (route) =>
        route.fulfill({ json: { user: viewer } }),
      );
    }
    if (capture) await page.clock.setFixedTime(new Date("2026-12-05T17:02:00Z"));
    await page.addInitScript(() => {
      const theme =
        /(?:^|; )codefight.theme=([^;]+)/.exec(document.cookie)?.[1] ?? "default";
      localStorage.setItem(
        "codefight.preferences",
        JSON.stringify({ theme, motion: "disabled" }),
      );
    });
    const fixtures = await mockTournaments(page, viewer);
    fixtures.boards["shared-cup"].standings.find(
      (entry) => entry.userId === viewer.id,
    )!.judgedSubmissions = 45;
    const history = [
      ...Array.from({ length: 44 }, (_, index) => ({
        ...fixtures.submissions[0],
        id: `own-${index}`,
        createdAt: new Date(
          Date.parse(fixtures.submissions[0].createdAt) + index * 1000,
        ).toISOString(),
      })),
      fixtures.submissions[1],
      { ...fixtures.submissions[0], id: "practice", tournamentId: undefined },
      {
        ...fixtures.submissions[0],
        id: "duel",
        tournamentId: undefined,
        matchId: "match",
      },
    ];
    let taskRequests = 0;
    let denied = false;
    let offline = false;
    await page.route("**/api/tasks/id/*", (route) => {
      taskRequests++;
      if (offline) return route.abort("failed");
      if (denied)
        return route.fulfill({
          status: 403,
          headers: { "X-Request-ID": "final-polish-access" },
          json: { error: "Access lost" },
        });
      const taskId = new URL(route.request().url()).pathname.split("/").at(-1)!;
      return route.fulfill({
        json: {
          task: {
            ...fixtures.challenge,
            taskId,
            submissionHistory: taskId === "task-1" ? history : [],
          },
        },
      });
    });
    const directory = "test-results/tournament-polish-final/screenshots";
    async function navigate(href: string) {
      const response = await page.goto(href);
      if (!response) await page.reload();
    }
    async function theme(value: string) {
      await context.addCookies([{ name: "codefight.theme", value, url: baseURL! }]);
    }
    async function screenshot(name: string) {
      if (!capture) return;
      await mkdir(directory, { recursive: true });
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator("html")).toHaveAttribute(
        "data-theme",
        name.includes("-light") ? "light" : "default",
      );
      await page.mouse.move(0, 0);
      await page.screenshot({ path: `${directory}/${name}.png`, animations: "disabled" });
    }
    if (capture) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await theme("default");
      await navigate("/tournaments");
      await page.getByRole("button", { name: "Completed", exact: true }).click();
      await expect(page.getByRole("region", { name: "Featured tournament" })).toHaveCount(
        0,
      );
      await screenshot("01-completed-desktop-dark");
      await theme("light");
      await navigate("/tournaments");
      await page.getByRole("button", { name: "Upcoming", exact: true }).click();
      await expect(
        page.getByRole("region", { name: "Featured tournament" }),
      ).toContainText("Open Registration");
      await screenshot("02-upcoming-desktop-light");
      await theme("default");
      await navigate("/tournaments/shared-cup#standings");
      await expect(
        page
          .getByRole("navigation", { name: "Tournament sections" })
          .getByRole("link", { name: "Standings", exact: true }),
      ).toHaveAttribute("aria-current", "location");
      await screenshot("03-standings-desktop-dark");
      await theme("light");
      await page.setViewportSize({ width: 390, height: 844 });
      await navigate("/tournaments/shared-cup#standings");
      await expect(
        page.getByRole("heading", { name: "Standings", exact: true }),
      ).toBeInViewport();
      await screenshot("04-standings-mobile-light");
    }
    await theme("default");
    await page.setViewportSize({ width: 1440, height: 900 });

    // When
    await navigate("/tournaments/shared-cup#submissions");
    await page.getByRole("button", { name: "Load my submissions", exact: true }).click();
    const section = page.getByRole("region", {
      name: "Your contest submissions",
      exact: true,
    });

    // Then
    await expect(section.getByRole("listitem")).toHaveCount(20);
    await expect(
      section.getByText("Showing 20 of 45 loaded submissions.", { exact: true }),
    ).toBeVisible();

    // When
    if (capture)
      await page
        .getByRole("navigation", { name: "Tournament sections" })
        .getByRole("link", { name: "Submissions", exact: true })
        .click();
    await screenshot("05-submissions-desktop-dark");
    const count = taskRequests;
    await section
      .getByRole("button", { name: "Show more loaded submissions", exact: true })
      .click();

    // Then
    await expect(section.getByRole("listitem")).toHaveCount(40);
    expect(taskRequests).toBe(count);

    // When
    if (capture) {
      await page.setViewportSize({ width: 390, height: 844 });
      await section
        .getByText("Showing 40 of 45 loaded submissions.", { exact: true })
        .scrollIntoViewIfNeeded();
      await screenshot("06-submissions-mobile-dark-expanded");
    }
    offline = true;
    await section
      .getByRole("button", { name: "Refresh submissions", exact: true })
      .click();

    // Then
    await expect(
      section.getByRole("button", { name: "Retry submissions", exact: true }),
    ).toBeVisible();
    await expect(section.getByRole("listitem")).toHaveCount(40);

    // When
    offline = false;
    await section.getByRole("button", { name: "Retry submissions", exact: true }).click();

    // Then
    await expect(section.getByRole("listitem")).toHaveCount(20);

    // When
    denied = true;
    await section
      .getByRole("button", { name: "Refresh submissions", exact: true })
      .click();

    // Then
    await expect(
      section.getByRole("link", { name: "Sign in", exact: true }),
    ).toBeVisible();
    await expect(section.getByRole("listitem")).toHaveCount(0);

    // When
    await page.waitForResponse(
      (response) => response.url().endsWith("/api/tournaments/shared-cup"),
      { timeout: 15_000 },
    );

    // Then
    await expect(section.getByRole("listitem")).toHaveCount(0);
    await expect(
      section.getByRole("button", { name: "Load my submissions", exact: true }),
    ).toHaveCount(0);

    // When
    if (capture) {
      denied = false;
      await navigate("/tournaments/shared-cup/problems/task-1");
      await expect(page.getByText("Solved", { exact: true })).toBeVisible();
      await expect(page.locator(".monaco-editor")).toHaveCount(1);
      await screenshot("07-workspace-mobile-dark");
    }
  });
});
