import { credentials, expect, integrationSuite, test } from "./support/fixtures";
import { disableSpeculativePrefetch } from "./fixtures/compose-navigation";

integrationSuite();
test("register, sign out and sign in through the browser", async ({ page, context }) => {
  // Given
  const account = credentials("auth");
  await disableSpeculativePrefetch(context);
  await page.goto("/signup");

  // When
  await page.getByLabel("Username", { exact: true }).fill(account.username);
  await page.getByLabel("Email address", { exact: true }).fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("checkbox", { name: "Accept terms and privacy policy" }).check();
  await page.getByRole("button", { name: "Create Account", exact: true }).click();

  // Then
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("banner")).toContainText(account.username);

  // When
  await page.getByRole("button", { name: account.username, exact: true }).click();
  await page.getByRole("menuitem", { name: /sign out/i }).click();

  // Then
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Sign In", exact: true }),
  ).toBeVisible();

  // When
  await page
    .getByRole("banner")
    .getByRole("link", { name: "Sign In", exact: true })
    .click();
  await page.getByLabel("Email address", { exact: true }).fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();

  // Then
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("banner")).toContainText(account.username);
});
