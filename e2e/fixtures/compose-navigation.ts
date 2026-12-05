import type { BrowserContext } from "@playwright/test";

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
