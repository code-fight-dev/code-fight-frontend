import { expect, type BrowserContext, type Page } from "@playwright/test";

// SSR requests from all players share the same one-minute /auth/me quota.
// Only retry the initial GET if the signed-in player lands on a guest page.
export async function openAsPlayer(page: Page, path: string, username: string) {
  const banner = page.getByRole("banner");
  const guest = banner.getByRole("link", { name: "Sign In", exact: true });
  await expect
    .poll(
      async () => {
        const response = await page.goto(path);
        expect(response?.status()).toBe(200);
        await expect(banner).toBeVisible();
        return new URL(page.url()).pathname === "/signin" || (await guest.isVisible());
      },
      { intervals: [5000, 10000, 15000], timeout: 80000 },
    )
    .toBe(false);
  await expect(banner).toContainText(username);
}

// Test actual navigations without spending the local API's shared SSR auth
// rate limit on speculative Next.js route requests.
export async function disableSpeculativePrefetch(context: BrowserContext) {
  await context.route("**/*", (route) => {
    const headers = route.request().headers();
    return headers["next-router-prefetch"] || headers.purpose === "prefetch"
      ? route.abort()
      : route.fallback();
  });
}
