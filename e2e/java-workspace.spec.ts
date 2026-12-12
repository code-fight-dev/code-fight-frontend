import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const composeApiURL = process.env.PLAYWRIGHT_COMPOSE_API_URL;

test("Java catalog starter, run and submit through the challenge workspace", async ({
  page,
  baseURL,
}) => {
  test.skip(
    !composeApiURL,
    "Set PLAYWRIGHT_COMPOSE_API_URL to the local Compose backend",
  );
  test.setTimeout(300_000);

  const apiURL = new URL(composeApiURL!);
  expect(["localhost", "127.0.0.1"]).toContain(apiURL.hostname);
  expect(new URL(baseURL!).hostname).toBe(apiURL.hostname);

  const suffix = randomUUID().slice(0, 8);
  const signUp = await page.request.post(`${apiURL.origin}/auth/sign-up`, {
    data: {
      username: `java_${suffix}`,
      email: `java_${suffix}@example.com`,
      password: `Java-${randomUUID()}!42`,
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
  expect(task.supportedLanguages).toContain("java");
  expect(task.languageVersions.java).toBe("21");
  const starter = task.starterCodeByLanguage.java;
  expect(starter).toContain("public class Main");
  expect(starter).toContain('return "";');

  await page.goto("/challenges/mirror-log");
  await page.getByRole("button", { name: "Language", exact: true }).click();
  await page.getByRole("option", { name: "Java", exact: true }).click();
  await expect(page.getByText("Main.java", { exact: true })).toBeVisible();
  const editor = page.locator(".monaco-editor");
  await expect(editor).toContainText("public class Main");

  const lineEnding = starter.includes("\r\n") ? "\r\n" : "\n";
  const palindromeSolution = starter.replace(
    'return "";',
    [
      'String value = input.replaceAll("[^A-Za-z0-9]", "").toLowerCase(java.util.Locale.ROOT);',
      "return Boolean.toString(value.contentEquals(new StringBuilder(value).reverse()));",
    ].join(`${lineEnding}        `),
  );

  for (const verdict of ["accepted", "compile_error"] as const) {
    const sourceCode =
      verdict === "accepted"
        ? palindromeSolution
        : "public class Main { invalid syntax }";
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
          language: "java",
          language_version: task.languageVersions.java,
          source_code: sourceCode,
        });
        await expect(page.locator("pre").filter({ hasText: "Verdict:" })).toContainText(
          verdict === "accepted" ? "Verdict: Accepted" : "Verdict: Compile Error",
          { timeout: 120_000 },
        );
      });
    }
  }
});
