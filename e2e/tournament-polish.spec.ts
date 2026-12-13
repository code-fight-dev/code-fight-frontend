import { expect, test, type Page } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import type { Viewer } from "../src/entities/viewer";
import { createViewerFixture } from "../src/test/fixtures/viewer";
import { tournamentPolishFixtures } from "./fixtures/tournament-polish";
import { disableSpeculativePrefetch } from "./fixtures/compose-navigation";

const api = process.env.PLAYWRIGHT_COMPOSE_API_URL;

test.beforeEach(async ({ context }) => disableSpeculativePrefetch(context));

async function mockCatalog(page: Page, viewer = createViewerFixture("other-viewer")) {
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

test("hub filters the loaded catalog with native keyboard controls", async ({ page }) => {
  // Given
  await mockCatalog(page);

  // When
  await page.goto("/tournaments");
  const catalog = page.getByRole("region", { name: "Tournament catalog", exact: true });

  // Then
  await expect(page.getByRole("button", { name: "Live", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Upcoming", exact: true }).focus();

  // When
  await page.keyboard.press("Enter");

  // Then
  await expect(
    catalog.getByRole("link", {
      name: "Winter Code Cup · Open Registration",
      exact: true,
    }),
  ).toBeVisible();

  // When
  await page
    .getByRole("searchbox", { name: "Search loaded tournaments" })
    .fill("unknown title");

  // Then
  await expect(page.getByText("No matching tournaments in this list")).toBeVisible();

  // When
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page
    .getByRole("combobox", { name: "Tournament format filter" })
    .selectOption("round_robin");

  // Then
  await expect(
    catalog.getByRole("link", {
      name: "Winter Code Cup · Open Registration",
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(page.getByText(/up to 50 recent tournaments/)).toBeVisible();
});

test("details expose only server-available sections and preserve section deep links", async ({
  page,
}) => {
  // Given
  await mockCatalog(page);

  // When
  await page.goto("/tournaments/upcoming-cup");

  // Then
  await expect(
    page.getByText("The bracket will appear after the scheduled start."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Bracket", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Submissions", exact: true })).toHaveCount(
    0,
  );

  // When
  await page.goto("/tournaments/shared-cup#standings");

  // Then
  await expect(
    page.getByRole("heading", { name: "Standings", exact: true }),
  ).toBeInViewport();

  // When
  await page.getByRole("button", { name: "View results for bob" }).click();

  // Then
  await expect(
    page.getByRole("region", { name: "bob's result", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "View profile", exact: true }),
  ).toHaveAttribute("href", "/u/bob");
});

test("mobile bracket deep links select the stored round without resetting it on polling", async ({
  page,
}) => {
  // Given
  await mockCatalog(page);
  await page.setViewportSize({ width: 390, height: 844 });

  // When
  await page.goto("/tournaments/tournament-id#bracket-slot-slot-3-1");
  const selector = page.getByLabel("Round", { exact: true });

  // Then
  await expect(selector).toHaveValue("3");
  await expect(
    page.getByRole("article", { name: "Round 3, match 1", exact: true }),
  ).toBeInViewport();

  // When
  await selector.selectOption("1");
  await page.waitForResponse(
    (response) => response.url().endsWith("/api/tournaments/tournament-id"),
    { timeout: 15_000 },
  );

  // Then
  await expect(selector).toHaveValue("1");
});

test.describe("authenticated Compose polish regression", () => {
  const email = process.env.PLAYWRIGHT_TOURNAMENT_ORGANIZER_EMAIL;
  const password = process.env.PLAYWRIGHT_TOURNAMENT_ORGANIZER_PASSWORD;
  test.skip(
    process.env.PLAYWRIGHT_TOURNAMENT_POLISH_UI !== "1" || !api || !email || !password,
    "Uses the dedicated local Compose account",
  );
  let cookies: Awaited<
    ReturnType<import("@playwright/test").APIRequestContext["storageState"]>
  >["cookies"];
  let viewer: Viewer;
  test.beforeAll(async ({ request }) => {
    const response = await request.post(`${api}/auth/sign-in`, {
      data: { email, password },
    });
    expect(response.ok()).toBe(true);
    viewer = (await response.json()).user;
    cookies = (await request.storageState()).cookies;
  });
  test.beforeEach(async ({ context }) => context.addCookies(cookies));

  test("workspace source access loss clears private history and prevents more submissions", async ({
    page,
  }) => {
    // Given
    const fixtures = await mockCatalog(page, viewer);
    let denied = false;
    await page.route("**/api/tasks/id/*", (route) =>
      route.fulfill(
        denied
          ? { status: 401, json: { error: "Session expired" } }
          : {
              json: {
                task: {
                  ...fixtures.challenge,
                  taskId: new URL(route.request().url()).pathname.split("/").at(-1)!,
                  submissionHistory: new URL(route.request().url()).pathname.endsWith(
                    "/task-1",
                  )
                    ? fixtures.submissions
                    : [],
                },
              },
            },
      ),
    );

    // When
    await page.goto("/tournaments/shared-cup/problems/task-1");
    await page.getByRole("button", { name: "Submissions", exact: true }).click();
    await page
      .getByRole("button", { name: "View solution", exact: true })
      .first()
      .click();

    // Then
    await expect(
      page.getByRole("region", { name: "Read-only solution source" }),
    ).toBeVisible();

    // When
    denied = true;
    await page.getByRole("button", { name: "Refresh solution", exact: true }).click();

    // Then
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "no longer has access to contest submissions" }),
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Read-only solution source" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Submit to contest", exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText("Solved", { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Refresh problem activity", exact: true }),
    ).toBeDisabled();
  });

  test("network retry preserves an owned source and browser clock drift does not close submissions", async ({
    page,
  }) => {
    // Given
    const fixtures = await mockCatalog(page, viewer);
    let offline = false;
    await page.route("**/api/tasks/id/*", (route) =>
      offline
        ? route.abort("failed")
        : route.fulfill({
            json: {
              task: {
                ...fixtures.challenge,
                taskId: new URL(route.request().url()).pathname.split("/").at(-1)!,
                submissionHistory: new URL(route.request().url()).pathname.endsWith(
                  "/task-1",
                )
                  ? fixtures.submissions
                  : [],
              },
            },
          }),
    );
    await page.clock.setFixedTime(new Date("2050-01-01T00:00:00Z"));

    // When
    await page.goto("/tournaments/shared-cup/problems/task-1");

    // Then
    await expect(
      page.getByRole("button", { name: "Submit to contest", exact: true }),
    ).toBeEnabled();

    // When
    await page.getByRole("button", { name: "Submissions", exact: true }).click();
    await page
      .getByRole("button", { name: "View solution", exact: true })
      .first()
      .click();
    const source = page.getByRole("region", { name: "Read-only solution source" });

    // Then
    await expect(source).toBeVisible();

    // When
    offline = true;
    await page.getByRole("button", { name: "Refresh solution", exact: true }).click();

    // Then
    await expect(
      page.getByRole("button", { name: "Retry solution", exact: true }),
    ).toBeVisible();
    await expect(source).toBeVisible();

    // When
    offline = false;
    await page.getByRole("button", { name: "Retry solution", exact: true }).click();

    // Then
    await expect(
      page.getByRole("button", { name: "Retry solution", exact: true }),
    ).toHaveCount(0);

    // When
    await page.clock.setFixedTime(new Date("2000-01-01T00:00:00Z"));

    // Then
    await expect(
      page.getByRole("button", { name: "Submit to contest", exact: true }),
    ).toBeEnabled();
  });

  test("account navigation fits tablet and laptop without overlapping the main links", async ({
    page,
  }) => {
    // Given
    await mockCatalog(page, viewer);
    await page.setViewportSize({ width: 1024, height: 768 });

    // When
    await page.goto("/tournaments");
    const header = page.getByRole("banner");

    // Then
    await expect(
      header.getByRole("navigation", { name: "Primary navigation" }),
    ).toBeHidden();

    // When
    await header
      .getByRole("button", { name: "Open navigation menu", exact: true })
      .click();

    // Then
    await expect(
      header.getByRole("link", { name: "Tournaments", exact: true }),
    ).toBeVisible();

    // When
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1280, height: 800 });
    const navigation = header.getByRole("navigation", { name: "Primary navigation" });

    // Then
    await expect(navigation).toBeVisible();
    const navBounds = await navigation.boundingBox();
    const bellBounds = await header
      .getByRole("button", { name: /notifications/i })
      .first()
      .boundingBox();
    expect(navBounds!.x + navBounds!.width).toBeLessThanOrEqual(bellBounds!.x);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
  });

  test("practice keeps the existing Monaco workspace and controls", async ({ page }) => {
    // When
    const response = await page.goto("/challenges/mirror-log");

    // Then
    expect(response?.status()).toBe(200);
    await expect(page.locator(".monaco-editor")).toHaveCount(1);
    await expect(
      page.getByRole("button", { name: "Run Code", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Submit", exact: true })).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Workspace sections" }),
    ).toHaveCount(0);
  });

  test("mobile workspace sections reach the editor and contest surfaces follow both themes", async ({
    page,
    context,
    baseURL,
  }) => {
    // Given
    const fixtures = await mockCatalog(page, viewer);
    await page.route("**/api/tasks/id/*", (route) =>
      route.fulfill({
        json: {
          task: {
            ...fixtures.challenge,
            taskId: new URL(route.request().url()).pathname.split("/").at(-1)!,
            submissionHistory: new URL(route.request().url()).pathname.endsWith("/task-1")
              ? fixtures.submissions
              : [],
          },
        },
      }),
    );
    await page.addInitScript(() => {
      const theme =
        /(?:^|; )codefight.theme=([^;]+)/.exec(document.cookie)?.[1] ?? "default";
      localStorage.setItem(
        "codefight.preferences",
        JSON.stringify({ theme, motion: "disabled" }),
      );
    });
    const directory = "test-results/tournament-polish/after/workspace-background";
    await mkdir(directory, { recursive: true });
    for (const theme of ["default", "light"]) {
      await context.addCookies([
        { name: "codefight.theme", value: theme, url: baseURL! },
      ]);
      await page.setViewportSize({ width: 1440, height: 900 });

      // When
      await page.goto("/tournaments/shared-cup/problems/task-1");

      // Then
      await expect(page.locator(".monaco-editor")).toHaveCount(1);
      await page.evaluate(() => document.fonts.ready);
      const styles = await page.locator(".contest-workspace").evaluate((node) => {
        const style = getComputedStyle(node);
        return {
          backgroundImage: style.backgroundImage,
          backgroundColor: style.backgroundColor,
        };
      });
      expect(styles).toEqual({
        backgroundImage: "none",
        backgroundColor: "rgba(0, 0, 0, 0)",
      });
      await writeFile(`${directory}/${theme}-computed.json`, JSON.stringify(styles));
      for (const top of [0, 700]) {
        // When
        await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), top);
        await page.screenshot({
          path: `${directory}/${theme}-scroll-${top}.png`,
          animations: "disabled",
        });
      }
      await page.setViewportSize({ width: 390, height: 844 });
      const navigation = page.getByRole("navigation", { name: "Workspace sections" });
      await navigation.getByRole("link", { name: "Code editor", exact: true }).focus();
      await page.keyboard.press("Enter");

      // Then
      await expect(page.locator(".monaco-editor")).toBeInViewport();
      await expect(
        page.getByRole("button", { name: "Submit to contest", exact: true }),
      ).toBeVisible();
      await page.screenshot({
        path: `${directory}/${theme}-mobile-editor.png`,
        animations: "disabled",
      });
    }
  });
});
