import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { TournamentBoard } from "../src/entities/tournament";
import {
  reviewBoard,
  completedReviewBoard,
  reviewDraft,
  setReviewMatch,
} from "./fixtures/single-elimination-review";
import { bracketGeometry, expectBracketGeometry } from "./fixtures/bracket-geometry";

// Run with the test-only review API as both NEXT_PUBLIC_API_BASE_URL and INTERNAL_API_BASE_URL.
test.skip(
  process.env.PLAYWRIGHT_SINGLE_ELIMINATION_UI_REVIEW !== "1",
  "Opt-in screenshot collection using the local review API",
);
test.use({ locale: "en-US", timezoneId: "America/New_York" });
test.setTimeout(90_000);

const directory = resolve("test-results/single-elimination-ui-review-v2");
const sizes = {
  desktop: { width: 1440, height: 900 },
  laptop: { width: 1280, height: 800 },
  tablet: { width: 1024, height: 768 },
  mobile: { width: 390, height: 844 },
};
type Size = keyof typeof sizes;

test.beforeAll(async () => {
  await mkdir(directory, { recursive: true });
});
test.beforeEach(async ({ page, context, baseURL }) => {
  await context.addCookies([
    { name: "codefight.theme", value: "default", url: baseURL! },
    { name: "codefight.motion", value: "disabled", url: baseURL! },
  ]);
  await page.addInitScript(() =>
    localStorage.setItem(
      "codefight.preferences",
      JSON.stringify({ theme: "default", motion: "disabled" }),
    ),
  );
  await page.clock.setFixedTime(new Date("2026-12-05T17:02:00Z"));
});

async function role(page: Page, value: "organizer" | "participant") {
  await page.context().addCookies([
    {
      name: "review-role",
      value,
      url: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000",
    },
  ]);
}

async function showBoard(page: Page, board: TournamentBoard, size: Size) {
  await page.setViewportSize(sizes[size]);
  await page.route("**/api/tournaments/tournament-id", (route) =>
    route.fulfill({ json: board }),
  );
  expect((await page.goto("/tournaments/tournament-id"))?.status()).toBe(200);
  await expect(
    page.getByRole("heading", { name: "Winter Code Cup", exact: true }),
  ).toBeVisible();
  if (board.bracket!.slots.length || board.tournament.status === "completed")
    await expect(
      page.getByRole("region", { name: "Tournament bracket", exact: true }),
    ).toBeVisible();
  else
    await expect(
      page.getByText("The bracket will appear after the scheduled start."),
    ).toBeVisible();
}

async function capture(page: Page, name: string) {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  const cards = await page
    .getByRole("region", { name: "Tournament bracket", exact: true })
    .locator("article")
    .count();
  if (cards) {
    await expectBracketGeometry(page, cards);
    await writeFile(
      resolve(directory, `${name}.geometry.json`),
      JSON.stringify(await bracketGeometry(page), null, 2),
    );
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  await page.screenshot({
    path: resolve(directory, `${name}.png`),
    fullPage: true,
    animations: "disabled",
    caret: "hide",
  });
  if (
    cards &&
    (await bracketGeometry(page)).scroller.scrollWidth >
      (await bracketGeometry(page)).scroller.width + 1
  ) {
    const region = page.getByRole("region", { name: "Tournament bracket", exact: true });
    const final = region.getByRole("article").last();
    await final.scrollIntoViewIfNeeded();
    await page
      .getByRole("region", { name: "Tournament bracket", exact: true })
      .locator("svg[data-bracket-connections]")
      .evaluate((svg) => {
        const scroller = svg.parentElement!.parentElement!;
        scroller.scrollTo({ left: scroller.scrollWidth, behavior: "instant" });
      });
    await expect
      .poll(async () => (await bracketGeometry(page)).scroller.scrollLeft)
      .toBeGreaterThan(0);
    await expectBracketGeometry(page, cards);
    await expect(final).toBeInViewport();
    await writeFile(
      resolve(directory, `${name}-right.geometry.json`),
      JSON.stringify(await bracketGeometry(page), null, 2),
    );
    // Full-page capture resets nested scroll positions in Chromium; keep this detail at the actual viewport size.
    await page.screenshot({
      path: resolve(directory, `${name}-right.png`),
      fullPage: false,
      animations: "disabled",
      caret: "hide",
    });
  }
}

for (const size of ["desktop", "mobile"] as const) {
  test(`01 organizer publication ${size}`, async ({ page }) => {
    // Given
    await page.clock.setFixedTime(new Date("2026-12-05T16:30:00Z"));
    await role(page, "organizer");
    await page.setViewportSize(sizes[size]);

    // When
    const response = await page.goto("/organizer/tournaments");

    // Then
    expect(response?.status()).toBe(200);

    // When
    await page.getByRole("button", { name: new RegExp(reviewDraft.title) }).click();
    await page.getByLabel("Tournament format").selectOption("single_elimination");
    await page.getByLabel("Tournament challenge").selectOption("mirror-log");
    for (const [label, value] of [
      ["Registration closes", "2026-12-05T11:55"],
      ["Scheduled start", "2026-12-05T12:00"],
      ["Scheduled end", "2026-12-05T15:00"],
    ])
      await page.getByLabel(label, { exact: true }).fill(value);

    // Then
    await expect(
      page.getByRole("button", { name: "Publish and open registration" }),
    ).toBeEnabled();
    await capture(page, `01-organizer-${size}`);
  });
  test(`02 published before draw ${size}`, async ({ page }) => {
    // Given
    const board = reviewBoard(3);
    board.tournament.status = "published";
    board.bracket!.slots = [];
    board.fixtures = [];
    await page.clock.setFixedTime(new Date("2026-12-05T16:30:00Z"));

    // When
    await showBoard(page, board, size);

    // Then
    await expect(
      page.getByText("The bracket will appear after the scheduled start."),
    ).toBeVisible();
    await capture(page, `02-published-${size}`);
  });
}

test("03 three-player bracket with BYE", async ({ page }) => {
  // When
  await showBoard(page, reviewBoard(3), "desktop");

  // Then
  await expect(page.getByText("BYE · Automatic advance")).toBeVisible();
  await capture(page, "03-bracket-3-bye-desktop");
});

for (const size of ["desktop", "tablet", "mobile"] as const) {
  test(`04 eight-player bracket ${size}`, async ({ page }) => {
    // When
    await showBoard(page, reviewBoard(8), size);

    // Then
    await capture(page, `04-bracket-8-${size}`);
  });
}
test("04 eight-player bracket in the light theme", async ({ page, context, baseURL }) => {
  // Given
  await context.addCookies([{ name: "codefight.theme", value: "light", url: baseURL! }]);
  await page.addInitScript(() =>
    localStorage.setItem(
      "codefight.preferences",
      JSON.stringify({ theme: "light", motion: "disabled" }),
    ),
  );

  // When
  await showBoard(page, reviewBoard(8), "desktop");

  // Then
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await capture(page, "04-bracket-8-desktop-light");
});

for (const size of ["desktop", "laptop", "tablet", "mobile"] as const) {
  test(`05 sixteen-player bracket ${size}`, async ({ page }) => {
    // When
    await showBoard(page, reviewBoard(16), size);

    // Then
    await capture(page, `05-bracket-16-${size}`);
  });
}

test("06 organizer activation and replay controls", async ({ page }) => {
  // Given
  await role(page, "organizer");
  const board = reviewBoard(8);
  setReviewMatch(board, "slot-1-2", "replay_required");
  setReviewMatch(board, "slot-1-3", "running");
  setReviewMatch(board, "slot-1-4", "pending");

  // When
  await showBoard(page, board, "desktop");

  // Then
  await expect(page.getByRole("button", { name: "Activate match" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Schedule replay" })).toBeVisible();
  await capture(page, "06-organizer-controls-desktop");
});

for (const size of ["desktop", "mobile"] as const) {
  test(`07 participant readiness and arena entry ${size}`, async ({ page }) => {
    // Given
    await role(page, "participant");
    const board = reviewBoard(8);

    // When
    await showBoard(page, board, size);

    // Then
    await expectBracketGeometry(page, 7);

    // When
    setReviewMatch(board, "slot-1-1", "pending");
    await page.getByRole("button", { name: "Refresh results" }).click();

    // Then
    await expect(page.getByRole("button", { name: "Confirm readiness" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Open match" })).toHaveAttribute(
      "href",
      "/arena/match/match-slot-1-1",
    );
    await capture(page, `07-participant-${size}`);
  });
  test(`08 champion and final standings ${size}`, async ({ page }) => {
    // Given
    await page.clock.setFixedTime(new Date("2026-12-05T19:30:00Z"));

    // When
    await showBoard(page, completedReviewBoard(), size);

    // Then
    await expect(page.getByText("Champion", { exact: true })).toBeVisible();
    await expect(page.getByRole("status")).toContainText("alex_kuznetsov");
    await expect(page.getByLabel("Round", { exact: true })).toHaveValue("3");
    if (size === "mobile") await expect(page.getByRole("article")).toHaveCount(1);
    await capture(page, `08-champion-${size}`);
  });
  test(`10 participation history ${size}`, async ({ page }) => {
    // Given
    await role(page, "participant");
    await page.setViewportSize(sizes[size]);

    // When
    const response = await page.goto("/tournaments");

    // Then
    expect(response?.status()).toBe(200);
    const history = page.getByRole("region", { name: "Your participation history" });
    await expect(history.getByText("#2", { exact: true })).toBeVisible();
    await expect(history.getByText("(+12)", { exact: true })).toBeVisible();
    await capture(page, `10-history-${size}`);
  });
}

test("09 completed tournament without a champion", async ({ page }) => {
  // Given
  await page.clock.setFixedTime(new Date("2026-12-05T20:01:00Z"));

  // When
  await showBoard(page, completedReviewBoard(false), "desktop");

  // Then
  await expect(page.getByText("Tournament completed without a champion.")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("No champion");
  await expect(page.getByText("Champion", { exact: true })).toHaveCount(0);
  await capture(page, "09-no-champion-desktop");
});

test("11 mobile round selector preserves the selection during polling", async ({
  page,
}) => {
  // Given
  const board = reviewBoard(16);

  // When
  await showBoard(page, board, "mobile");
  const bracket = page.getByRole("region", { name: "Tournament bracket", exact: true });
  const selector = page.getByLabel("Round", { exact: true });

  // Then
  await expect(selector).toHaveValue("1");
  await expect(bracket.getByRole("article")).toHaveCount(8);
  await capture(page, "11-selector-first-round-mobile");

  // When
  await selector.selectOption({ label: "Semifinals" });

  // Then
  await expect(bracket.getByRole("article")).toHaveCount(2);
  await capture(page, "11-selector-semifinals-mobile");

  // When
  setReviewMatch(board, "slot-1-2", "running");
  const poll = await page.waitForResponse(
    (response) => response.url().endsWith("/api/tournaments/tournament-id"),
    { timeout: 15_000 },
  );

  // Then
  expect((await poll.json()).bracket.slots[1].status).toBe("running");
  await expect(selector).toHaveValue("3");
  await expect(bracket.getByRole("article")).toHaveCount(2);

  // When
  await selector.selectOption({ label: "Final" });

  // Then
  await expect(bracket.getByRole("article")).toHaveCount(1);
  await capture(page, "11-selector-final-mobile");
});

test("participant opens their current semifinal on mobile", async ({ page }) => {
  // Given
  await role(page, "participant");
  const board = completedReviewBoard();
  board.tournament.status = "running";
  board.tournament.completedAt = null;
  board.bracket!.championId = null;
  const semifinal = board.bracket!.slots.find((slot) => slot.id === "slot-2-1")!;
  semifinal.winnerId = null;
  setReviewMatch(board, semifinal.id, "pending");
  const final = board.bracket!.slots.at(-1)!;
  Object.assign(final, {
    status: "waiting",
    player1: null,
    player2: null,
    player1Id: null,
    player2Id: null,
    winnerId: null,
    matchId: null,
  });
  board.fixtures = board.fixtures.filter((fixture) => fixture.id !== final.fixtureId);

  // When
  await showBoard(page, board, "mobile");

  // Then
  await expect(page.getByLabel("Round", { exact: true })).toHaveValue("2");
  await expect(page.getByRole("article")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Confirm readiness" })).toBeVisible();
  await expectBracketGeometry(page, 7);
});

test("12 mobile standings support horizontal touch and keyboard scrolling", async ({
  page,
}) => {
  // Given
  await showBoard(page, completedReviewBoard(), "mobile");

  await expect(page.getByLabel("Round", { exact: true })).toHaveValue("3");
  const standings = page.getByRole("region", {
    name: "Standings, scroll horizontally to see all columns",
    exact: true,
  });
  await expect(page.getByText("Swipe or scroll to see all columns")).toBeVisible();

  // When
  await standings.evaluate((node) =>
    window.scrollTo({
      top: node.closest("section")!.getBoundingClientRect().top + scrollY - 110,
      behavior: "instant",
    }),
  );
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: resolve(directory, "12-standings-mobile-left.png"),
    animations: "disabled",
  });
  await standings.evaluate((node) =>
    (node as HTMLElement).focus({ preventScroll: true }),
  );
  await page.keyboard.press("ArrowRight");

  // Then
  await expect
    .poll(() => standings.evaluate((node) => node.scrollLeft))
    .toBeGreaterThan(0);

  // When
  await standings.evaluate((node) =>
    node.scrollTo({ left: node.scrollWidth, behavior: "instant" }),
  );

  // Then
  await expect
    .poll(() => standings.evaluate((node) => node.scrollLeft))
    .toBeGreaterThan(0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: resolve(directory, "12-standings-mobile-right.png"),
    animations: "disabled",
  });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
});

for (const theme of ["default", "light"] as const) {
  test(`13 background at the first viewport boundary in ${theme} theme`, async ({
    page,
    context,
    baseURL,
  }) => {
    // Given
    await context.addCookies([{ name: "codefight.theme", value: theme, url: baseURL! }]);
    await page.addInitScript(
      (theme) =>
        localStorage.setItem(
          "codefight.preferences",
          JSON.stringify({ theme, motion: "disabled" }),
        ),
      theme,
    );

    // When
    await showBoard(page, reviewBoard(16), "desktop");

    // Then
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expectBracketGeometry(page, 15);
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
    await page.mouse.move(0, 0);
    for (const [label, top] of [
      ["top", 0],
      ["scrolled", 450],
    ] as const) {
      // When
      await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), top);

      // Then
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(top);
      await page.screenshot({
        path: resolve(directory, `13-background-${theme}-${label}.png`),
        animations: "disabled",
      });
    }
    await writeFile(
      resolve(directory, `13-background-${theme}.json`),
      JSON.stringify(
        await page.locator("body").evaluate((body) => {
          const style = getComputedStyle(body);
          return {
            viewport: innerHeight,
            scrollY,
            bodyHeight: body.scrollHeight,
            background: style.background,
            attachment: style.backgroundAttachment,
          };
        }),
        null,
        2,
      ),
    );
  });
}
