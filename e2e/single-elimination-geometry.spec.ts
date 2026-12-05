import { expect, test } from "@playwright/test";
import { reviewBoard, setReviewMatch } from "./fixtures/single-elimination-review";
import { bracketGeometry, expectBracketGeometry } from "./fixtures/bracket-geometry";

for (const [width, height] of [
  [1024, 768],
  [1280, 800],
  [1440, 900],
]) {
  test(`sixteen-player SVG covers its scrollable content at ${width}x${height}`, async ({
    page,
  }, testInfo) => {
    // Given
    await page.setViewportSize({ width, height });
    const board = reviewBoard(16);
    await page.route("**/api/tournaments/tournament-id", (route) =>
      route.fulfill({ json: board }),
    );

    // When
    await page.goto("/tournaments/tournament-id");

    // Then
    await expect(page.getByRole("article")).toHaveCount(15);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator("svg path[data-from-slot]")).toHaveCount(14);
    const initial = await bracketGeometry(page);
    await testInfo.attach("geometry", {
      body: JSON.stringify(initial, null, 2),
      contentType: "application/json",
    });
    await expectBracketGeometry(page, 15);
    const region = page.getByRole("region", { name: "Tournament bracket", exact: true });
    await region.locator("svg[data-bracket-connections]").evaluate((svg) => {
      const scroller = svg.parentElement!.parentElement!;
      scroller.scrollLeft = scroller.scrollWidth;
    });
    await expectBracketGeometry(page, 15);
  });
}

test("mobile guest navigation keeps authentication actions in the menu without overlapping the logo", async ({
  page,
}) => {
  // Given
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/tournaments/tournament-id", (route) =>
    route.fulfill({ json: reviewBoard(3) }),
  );

  // When
  await page.goto("/tournaments/tournament-id");
  const header = page.getByRole("banner");

  // Then
  await expect(header.locator('a[href="/signin"]').first()).toBeHidden();
  await expect(header.locator('a[href="/signup"]').first()).toBeHidden();
  await expect(header.getByRole("link", { name: "Arena.", exact: true })).toBeVisible();

  // When
  await header.getByRole("button", { name: "Open navigation menu" }).click();

  // Then
  await expect(header.getByRole("link", { name: "Sign In", exact: true })).toBeVisible();
  await expect(header.getByRole("link", { name: "Join Now", exact: true })).toBeVisible();
});

test("connections follow resizing, wrapped names and status-driven card heights", async ({
  page,
}) => {
  // Given
  const board = reviewBoard(8);
  await page.route("**/api/tournaments/tournament-id", (route) =>
    route.fulfill({ json: board }),
  );

  // When
  await page.goto("/tournaments/tournament-id");

  // Then
  await expect(page.getByRole("article")).toHaveCount(7);
  await expectBracketGeometry(page, 7);
  // Change an actual card's height without changing slots: ResizeObserver must update its connections.
  await page
    .getByRole("article", { name: "Round 1, match 1", exact: true })
    .evaluate((card) => {
      (card as HTMLElement).style.minHeight = "380px";
    });
  await expectBracketGeometry(page, 7);
  for (const [width, height] of [
    [1024, 768],
    [1440, 900],
    [1280, 800],
  ]) {
    // When
    await page.setViewportSize({ width, height });

    // Then
    await expectBracketGeometry(page, 7);
  }

  // When
  setReviewMatch(board, "slot-1-1", "pending");
  await page.getByRole("button", { name: "Refresh results" }).click();

  // Then
  await expect(page.getByText("Ready by")).toBeVisible();
  await expectBracketGeometry(page, 7);
});

for (const [width, height] of [
  [1024, 768],
  [390, 844],
]) {
  test(`server round links navigate to their cards at ${width}x${height}`, async ({
    page,
  }) => {
    // Given
    await page.setViewportSize({ width, height });
    const board = reviewBoard(16);
    await page.route("**/api/tournaments/tournament-id", (route) =>
      route.fulfill({ json: board }),
    );

    // When
    await page.goto("/tournaments/tournament-id");
    const first = page.getByRole("article", { name: "Round 1, match 1", exact: true });
    await first
      .getByRole("link", { name: "Winner → Quarterfinals, match 1, side 1" })
      .click();

    // Then
    await expect(page).toHaveURL(/#bracket-slot-slot-2-1$/);
    await expect(
      page.getByRole("article", { name: "Round 2, match 1", exact: true }),
    ).toBeInViewport();
    await expect
      .poll(async () => {
        const target = await page
          .getByRole("article", { name: "Round 2, match 1", exact: true })
          .boundingBox();
        const header = await page.getByRole("banner").boundingBox();
        return Boolean(target && header && target.y >= header.y + header.height - 1);
      })
      .toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
  });
}
