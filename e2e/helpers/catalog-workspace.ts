import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type { ChallengeLanguage } from "../../src/entities/challenge/model/types";
import { disableSpeculativePrefetch, openAsPlayer } from "../fixtures/compose-navigation";

type RuntimeScenario = {
  language: ChallengeLanguage;
  label: string;
  version: string;
  fileName: string;
  starterMarker: string;
  solutionLines: string[];
  invalidSource: string;
};

export async function verifyCatalogWorkspace(
  page: Page,
  baseURL: string | undefined,
  runtime: RuntimeScenario,
) {
  const composeApiURL = process.env.PLAYWRIGHT_COMPOSE_API_URL;
  test.skip(
    !composeApiURL,
    "Set PLAYWRIGHT_COMPOSE_API_URL to the local Compose backend",
  );
  test.setTimeout(300_000);

  const apiURL = new URL(composeApiURL!);
  expect(["localhost", "127.0.0.1"]).toContain(apiURL.hostname);
  expect(new URL(baseURL!).hostname).toBe(apiURL.hostname);

  const suffix = randomUUID().slice(0, 8);
  const username = `${runtime.language}_${suffix}`;
  const signUp = await page.request.post(`${apiURL.origin}/auth/sign-up`, {
    data: {
      username,
      email: `${runtime.language}_${suffix}@example.com`,
      password: `Runtime-${randomUUID()}!42`,
    },
  });
  expect(signUp.status()).toBe(201);

  const catalog = await page.request.get(`${apiURL.origin}/api/tasks/mirror-log`);
  expect(catalog.ok()).toBe(true);
  const { task } = (await catalog.json()) as {
    task: {
      taskId: string;
      supportedLanguages: string[];
      languageVersions: Record<string, string>;
      starterCodeByLanguage: Record<string, string>;
    };
  };
  expect(task.supportedLanguages).toContain(runtime.language);
  expect(task.languageVersions[runtime.language]).toBe(runtime.version);
  const starter = task.starterCodeByLanguage[runtime.language];
  expect(starter).toContain(runtime.starterMarker);
  expect(starter).toContain('return "";');

  await disableSpeculativePrefetch(page.context());
  await openAsPlayer(page, "/challenges/mirror-log", username);
  await page.getByRole("button", { name: "Language", exact: true }).click();
  await page.getByRole("option", { name: runtime.label, exact: true }).click();
  await expect(page.getByText(runtime.fileName, { exact: true })).toBeVisible();
  const editor = page.locator(".monaco-editor");
  await expect(editor).toContainText(runtime.starterMarker);

  const lineEnding = starter.includes("\r\n") ? "\r\n" : "\n";
  const palindromeSolution = starter.replace(
    'return "";',
    runtime.solutionLines.join(`${lineEnding}        `),
  );

  for (const verdict of ["accepted", "compile_error"] as const) {
    const sourceCode =
      verdict === "accepted" ? palindromeSolution : runtime.invalidSource;
    await editor.click();
    await page.keyboard.press("ControlOrMeta+A");
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], {
      origin: new URL(page.url()).origin,
    });
    await page.evaluate((source) => navigator.clipboard.writeText(source), sourceCode);
    await page.keyboard.press("ControlOrMeta+V");

    for (const action of ["run", "submit"] as const) {
      await test.step(`${action}: ${verdict}`, async () => {
        const responsePromise = page.waitForResponse(
          (response) =>
            response.request().method() === "POST" &&
            response.url() ===
              `${apiURL.origin}/api/tasks/${task.taskId}/${action === "run" ? "runs" : "submissions"}`,
          { timeout: 30_000 },
        );
        await page
          .getByRole("button", {
            name: action === "run" ? "Run Code" : "Submit",
            exact: true,
          })
          .click();
        const response = await responsePromise;
        expect(response.ok()).toBe(true);
        expect(response.request().postDataJSON()).toEqual({
          language: runtime.language,
          language_version: task.languageVersions[runtime.language],
          source_code: sourceCode,
        });
        await expect(page.locator("pre").filter({ hasText: "Verdict:" })).toContainText(
          verdict === "accepted" ? "Verdict: Accepted" : "Verdict: Compile Error",
          { timeout: 120_000 },
        );
      });
    }
  }
}
