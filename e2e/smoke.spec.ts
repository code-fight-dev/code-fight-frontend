import { expect, test } from "@playwright/test";

test("home page opens", async ({ page }) => {
  // When
  await page.goto("/");

  // Then
  await expect(page).toHaveURL("/");
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Arena.", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("main")).toBeVisible();
});
