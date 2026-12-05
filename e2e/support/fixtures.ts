import { randomUUID } from "node:crypto";
import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";
import { makeOrganizer } from "./database";
import { apiURL, frontendURL } from "./environment";

export function credentials(label: string) {
  const username = `e2e_${label.replace(/[^a-z0-9]/gi, "_").slice(0, 8)}_${randomUUID().replaceAll("-", "").slice(0, 10)}`;
  return {
    username,
    email: `${username}@example.com`,
    password: `E2e-${randomUUID()}!42`,
  };
}

export async function disablePrefetch(context: BrowserContext) {
  // SSR prefetches share the Backend's per-IP authentication quota.
  await context.route("**/*", (route) => {
    const headers = route.request().headers();
    return headers["next-router-prefetch"] || headers.purpose === "prefetch"
      ? route.abort()
      : route.fallback();
  });
}

type Player = { page: Page; context: BrowserContext; username: string; id: string };
type Fixtures = {
  players: { create: (label: string, role?: "organizer") => Promise<Player> };
};
export const test = base.extend<Fixtures>({
  players: async ({ browser, baseURL }, provide) => {
    const contexts: BrowserContext[] = [];
    try {
      await provide({
        create: async (label, role) => {
          const context = await browser.newContext({ baseURL });
          contexts.push(context);
          await disablePrefetch(context);
          const account = credentials(label);
          const response = await context.request.post(
            `${process.env.PLAYWRIGHT_COMPOSE_API_URL}/auth/sign-up`,
            { data: account },
          );
          expect(response.status()).toBe(201);
          const { user } = await response.json();
          if (role) {
            makeOrganizer(user.id);
            const login = await context.request.post(
              `${process.env.PLAYWRIGHT_COMPOSE_API_URL}/auth/sign-in`,
              { data: { email: account.email, password: account.password } },
            );
            expect(login.ok()).toBe(true);
          }
          return {
            context,
            page: await context.newPage(),
            username: account.username,
            id: user.id,
          };
        },
      });
    } finally {
      await Promise.all(
        contexts.map(async (context) => {
          // Failed queue tests must not supply opponents to later scenarios.
          await context.request
            .delete(`${process.env.PLAYWRIGHT_COMPOSE_API_URL}/api/matches/queue`)
            .catch(() => undefined);
          await context.close();
        }),
      );
    }
  },
});

export function integrationSuite() {
  if (
    process.env.PLAYWRIGHT_COMPOSE_API_URL &&
    (process.env.PLAYWRIGHT_COMPOSE_API_URL !== apiURL ||
      process.env.PLAYWRIGHT_BASE_URL !== frontendURL)
  ) {
    throw new Error(
      "Integration fixtures require the isolated stack. Use bun run test:e2e:integration and PLAYWRIGHT_API_PORT / PLAYWRIGHT_FRONTEND_PORT for custom ports.",
    );
  }
  test.skip(
    !process.env.PLAYWRIGHT_COMPOSE_API_URL,
    "Run with bun run test:e2e:integration against the isolated Compose stack",
  );
  test.setTimeout(180_000);
}
export { expect };
