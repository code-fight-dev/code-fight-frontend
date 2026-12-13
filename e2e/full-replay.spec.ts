import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { disableSpeculativePrefetch, openAsPlayer } from "./fixtures/compose-navigation";

const api = process.env.PLAYWRIGHT_COMPOSE_API_URL;
const organizerEmail = process.env.PLAYWRIGHT_TOURNAMENT_ORGANIZER_EMAIL;
const organizerPassword = process.env.PLAYWRIGHT_TOURNAMENT_ORGANIZER_PASSWORD;
test.skip(!api, "Requires local Compose and Judge");
test.setTimeout(180_000);

async function actor(context: BrowserContext) {
  await disableSpeculativePrefetch(context);
  const username = `replay_${randomUUID().replaceAll("-", "").slice(0, 14)}`;
  const credentials = {
    email: `${username}@example.com`,
    password: `Replay-${randomUUID()}!42`,
  };
  const response = await context.request.post(`${api}/auth/sign-up`, {
    data: { username, ...credentials },
  });
  expect(response.status()).toBe(201);
  const { user } = await response.json();
  return { ...credentials, ...user } as {
    id: string;
    username: string;
    email: string;
    password: string;
  };
}

async function replaceCode(page: Page, code: string) {
  const editor = page.getByRole("textbox", { name: /Editor content/ }).first();
  await expect(editor).toBeVisible();
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText(code);
  await expect(page.locator(".monaco-editor .view-lines").first()).toContainText(
    code.split("\n")[0],
  );
}

async function selectLanguage(page: Page, language: string) {
  const control = page.getByLabel("Language", { exact: true });
  await control.evaluate(async (element) => {
    element.scrollIntoView({ block: "center", behavior: "instant" });
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
  await control.click();
  await page
    .getByRole("option", { name: language, exact: true })
    .click({ timeout: 10_000 });
  await expect(control).toContainText(language);
}

async function recordingReady(
  page: Page,
  path: string,
  route: string,
  submitLabel = "Submit",
) {
  const opened = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith(`${path}/session`) &&
      response.request().method() === "POST",
    { timeout: 30_000 },
  );
  await page.goto(route);
  const response = await opened;
  expect(response.ok()).toBe(true);
  await expect(
    page.getByRole("button", { name: submitLabel, exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("textbox", { name: /Editor content/ }).first(),
  ).toBeVisible();
  return response.json();
}

test("Arena persists both players' Monaco timelines and opens them in a fresh session", async ({
  browser,
  baseURL,
}, testInfo) => {
  // Given
  test.skip(
    !organizerEmail || !organizerPassword,
    "Requires a dedicated organizer for a deterministic fixture match",
  );
  expect(["localhost", "127.0.0.1"]).toContain(new URL(api!).hostname);
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  const fresh = await browser.newContext({ baseURL });
  const owner = await browser.newContext({ baseURL });
  try {
    const player = await actor(first);
    const opponent = await actor(second);
    expect(
      (
        await owner.request.post(`${api}/auth/sign-in`, {
          data: { email: organizerEmail, password: organizerPassword },
        })
      ).ok(),
    ).toBe(true);
    const created = await owner.request.post(`${api}/api/organizer/tournaments`, {
      data: {
        title: `Arena replay ${randomUUID().slice(0, 8)}`,
        slug: `replay-${randomUUID()}`,
      },
    });
    expect(created.ok()).toBe(true);
    const draft = (await created.json()).tournament;
    const tournamentURL = `${api}/api/tournaments/${draft.id}`;
    async function transition(status: string) {
      const managed = await owner.request.get(
        `${api}/api/organizer/tournaments/${draft.id}`,
      );
      expect(managed.ok()).toBe(true);
      const board = await managed.json();
      const response = await owner.request.post(
        `${api}/api/organizer/tournaments/${draft.id}/status`,
        {
          data: {
            status,
            expectedConfigVersion: board.tournament.configVersion,
            ...(status === "published" ? { taskSlug: "mirror-log" } : {}),
          },
        },
      );
      expect(response.ok()).toBe(true);
    }
    await transition("published");
    for (const context of [first, second])
      expect((await context.request.post(`${tournamentURL}/join`)).ok()).toBe(true);
    await transition("running");
    const board = await (await owner.request.get(tournamentURL)).json();
    const scheduled = await owner.request.post(
      `${api}/api/organizer/tournaments/${draft.id}/fixtures/${board.fixtures[0].id}`,
    );
    expect(scheduled.ok()).toBe(true);
    const match = { id: (await scheduled.json()).matchId };
    for (const context of [first, second])
      expect(
        (await context.request.post(`${api}/api/matches/${match.id}/start`)).ok(),
      ).toBe(true);
    const firstPage = await first.newPage();
    const errors: string[] = [];
    firstPage.on("pageerror", (error) => errors.push(error.message));
    const secondPage = await second.newPage();
    const path = `/api/matches/${match.id}/replay`;

    // When
    const firstSession = await recordingReady(
      firstPage,
      path,
      `/arena/match/${match.id}`,
    );
    const otherTab = await first.newPage();
    let otherSessionRequests = 0;
    otherTab.on("request", (request) => {
      if (new URL(request.url()).pathname.endsWith(`${path}/session`))
        otherSessionRequests++;
    });
    await otherTab.goto(`/arena/match/${match.id}`);
    await expect(
      otherTab.getByRole("button", { name: "Continue in this tab", exact: true }),
    ).toBeVisible();
    await expect(
      otherTab.getByRole("button", { name: "Submit", exact: true }),
    ).toBeDisabled();
    expect(otherSessionRequests).toBe(0);
    await otherTab.reload();
    await expect(
      otherTab.getByRole("button", { name: "Continue in this tab", exact: true }),
    ).toBeVisible();
    expect(otherSessionRequests).toBe(0);
    await firstPage.route(`**${path}/events?expectedOwnerId=*`, (route) =>
      route.abort("internetdisconnected"),
    );
    // Deliberate user inactivity must remain visible in the persisted recording.
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await replaceCode(firstPage, "// arena-first-draft");
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await replaceCode(firstPage, "// arena-first-before-transfer");
    const cacheKey = `codefight:replay:${path.slice(4)}:${player.id}`;
    const pendingEvents = (await firstPage.evaluate((key) => {
      const saved = JSON.parse(localStorage.getItem(key)!);
      return saved.pending.flatMap(
        (operation: { event?: { seq: number; t_ms: number } }) =>
          operation.event ? [operation.event] : [],
      );
    }, cacheKey)) as Array<{ seq: number; t_ms: number }>;
    expect(pendingEvents.at(-1)!.t_ms - pendingEvents[0].t_ms).toBeGreaterThanOrEqual(
      3000,
    );
    // When
    const transferred = otherTab.waitForResponse((response) =>
      new URL(response.url()).pathname.endsWith(`${path}/session`),
    );
    await otherTab
      .getByRole("button", { name: "Continue in this tab", exact: true })
      .click();
    expect((await (await transferred).json()).started_at).toBe(firstSession.started_at);
    await expect(
      firstPage.getByRole("button", { name: "Continue in this tab", exact: true }),
    ).toBeVisible();
    await expect(
      firstPage.getByRole("button", { name: "Submit", exact: true }),
    ).toBeDisabled();
    await expect(otherTab.locator(".monaco-editor .view-lines").first()).toContainText(
      "arena-first-before-transfer",
    );
    await replaceCode(otherTab, "// arena-other-tab");
    const savedSource = async () => {
      const response = await first.request.post(`${api}${path}/session`, {
        data: { language: "typescript", source_code: "starter" },
      });
      return (await response.json()).source_code;
    };
    await expect.poll(savedSource, { timeout: 15_000 }).toBe("// arena-other-tab");
    await firstPage.unroute(`**${path}/events?expectedOwnerId=*`);
    await firstPage
      .getByRole("button", { name: "Continue in this tab", exact: true })
      .click();
    await expect(
      firstPage.getByRole("button", { name: "Submit", exact: true }),
    ).toBeEnabled();
    await expect(firstPage.locator(".monaco-editor .view-lines").first()).toContainText(
      "arena-other-tab",
    );
    await otherTab.close();
    await recordingReady(secondPage, path, `/arena/match/${match.id}`);
    await replaceCode(secondPage, "// arena-second-final");
    await replaceCode(firstPage, "function Solve( {\n// arena-first-final");
    const submitted = firstPage.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/matches/${match.id}/submissions`) &&
        response.request().method() === "POST",
    );
    await firstPage.getByRole("button", { name: "Submit", exact: true }).click();
    const submissionResponse = await submitted;
    expect(submissionResponse.status()).toBe(201);
    const submission = await submissionResponse.json();
    await expect
      .poll(
        async () =>
          (
            await (
              await first.request.get(`${api}/api/submissions/${submission.id}`)
            ).json()
          ).verdict,
        { timeout: 60_000, intervals: [1000] },
      )
      .toBe("compile_error");
    await expect(
      firstPage.getByText(/compilation error|compile_error|compile error/i).first(),
    ).toBeVisible({ timeout: 15_000 });
    await secondPage.getByRole("button", { name: "Surrender", exact: true }).click();
    await secondPage.getByRole("button", { name: "Yes, surrender", exact: true }).click();

    // Then
    await expect
      .poll(
        async () =>
          (await (await first.request.get(`${api}/api/matches/${match.id}`)).json())
            .status,
      )
      .toBe("finished");
    expect((await first.request.get(`${api}${path}/tracks/${player.id}`)).status()).toBe(
      403,
    );
    expect((await first.request.get(`${api}${path}`)).status()).toBe(409);
    await transition("completed");
    const persistedTrack = await (
      await first.request.get(`${api}${path}/tracks/${player.id}`)
    ).json();
    for (const original of pendingEvents) {
      expect(
        persistedTrack.timeline.events.find(
          (event: { seq: number }) => event.seq === original.seq,
        )?.t_ms,
      ).toBe(original.t_ms);
    }
    await expect
      .poll(async () => {
        const response = await first.request.get(`${api}${path}/tracks/${player.id}`);
        const body = await response.json();
        return body.timeline?.events.some(
          (event: { type: string }) => event.type === "verdict",
        );
      })
      .toBe(true);
    const persisted = await (
      await first.request.get(`${api}${path}/tracks/${player.id}`)
    ).json();
    expect(persisted.timeline.snapshots[0].t_ms).toBe(0);
    expect(
      persisted.timeline.events.find(
        (event: { type: string }) => event.type === "replace",
      ).t_ms,
    ).toBeGreaterThanOrEqual(1000);

    // When
    await disableSpeculativePrefetch(fresh);
    expect(
      (
        await fresh.request.post(`${api}/auth/sign-in`, {
          data: { email: player.email, password: player.password },
        })
      ).ok(),
    ).toBe(true);
    const replay = await fresh.newPage();
    await replay.goto(`/arena/replay/${match.id}`);

    // Then
    await expect(replay.getByText("Replay", { exact: true })).toBeVisible();
    await expect(replay.getByLabel("Playback speed")).toContainText("1×");
    await expect(
      replay
        .getByRole("complementary")
        .getByRole("button", { name: /Compilation Error/ }),
    ).toBeVisible();

    // When
    await replay
      .getByRole("button", { name: /Submit #/ })
      .last()
      .click();
    await replay.getByRole("slider", { name: "Replay position" }).press("End");

    // Then
    await expect(replay.locator(".monaco-editor .view-lines").first()).toContainText(
      "arena-first-final",
    );
    const position = await replay.getByRole("slider").inputValue();

    // When
    await replay.getByLabel("Playback speed").click();
    await replay.getByRole("option", { name: "8×", exact: true }).click();

    // Then
    await expect(replay.getByRole("slider")).toHaveValue(position);

    // When
    await replay.getByRole("button", { name: "Events", exact: true }).click();

    // Then
    await expect(
      replay.getByRole("button", { name: "Events", exact: true }),
    ).toHaveAttribute("aria-expanded", "false");

    // When
    await replay.getByRole("button", { name: "Events", exact: true }).click();
    await replay
      .getByRole("complementary")
      .getByRole("button", { name: /Compilation Error/ })
      .click();
    await replay.getByRole("button", { name: opponent.username, exact: true }).click();
    await replay.getByRole("slider").press("End");

    // Then
    await expect(replay.locator(".monaco-editor .view-lines").first()).toContainText(
      "arena-second-final",
    );
    await expect(
      replay
        .getByRole("complementary")
        .getByRole("button", { name: /Compilation Error/ }),
    ).toHaveCount(0);
    await replay.screenshot({
      path: testInfo.outputPath("arena-two-player-replay.png"),
      fullPage: true,
    });
    expect(errors).toEqual([]);
  } finally {
    await first.close();
    await second.close();
    await fresh.close();
    await owner.close();
  }
});

test("shared problem-set preserves independent task starts, edits, activity and durable replay", async ({
  browser,
  baseURL,
}, testInfo) => {
  // Given
  test.skip(!organizerEmail || !organizerPassword, "Requires a dedicated organizer");
  test.setTimeout(360_000);
  const owner = await browser.newContext({ baseURL });
  const participant = await browser.newContext({ baseURL });
  const unrelated = await browser.newContext({ baseURL });
  const fresh = await browser.newContext({ baseURL });
  try {
    const player = await actor(participant);
    await actor(unrelated);
    expect(
      (
        await owner.request.post(`${api}/auth/sign-in`, {
          data: { email: organizerEmail, password: organizerPassword },
        })
      ).ok(),
    ).toBe(true);
    const created = await owner.request.post(`${api}/api/organizer/tournaments`, {
      data: {
        title: `Two task replay ${randomUUID().slice(0, 8)}`,
        slug: `replay-${randomUUID()}`,
      },
    });
    expect(created.ok()).toBe(true);
    const draft = (await created.json()).tournament;
    const starts = Date.now() + 90_000;
    const ends = starts + 90_000;
    const published = await owner.request.post(
      `${api}/api/organizer/tournaments/${draft.id}/status`,
      {
        data: {
          status: "published",
          expectedConfigVersion: draft.configVersion,
          format: "shared_problem_set",
          taskSlugs: ["mirror-log", "signal-stabilizer"],
          registrationClosesAt: new Date(starts).toISOString(),
          startsAt: new Date(starts).toISOString(),
          endsAt: new Date(ends).toISOString(),
        },
      },
    );
    expect(published.ok()).toBe(true);
    const boardURL = `${api}/api/tournaments/${draft.id}`;
    expect((await participant.request.post(`${boardURL}/join`)).ok()).toBe(true);
    const page = await participant.newPage();
    await page.goto(`/tournaments/${draft.id}`);

    // When
    await expect
      .poll(
        async () =>
          (await (await participant.request.get(boardURL)).json()).tournament.status,
        { timeout: 110_000, intervals: [1000] },
      )
      .toBe("running");
    const board = await (await participant.request.get(boardURL)).json();
    const [first, second] = board.problems as Array<{ taskId: string; title: string }>;
    const firstPath = `/api/tournaments/${draft.id}/problems/${first.taskId}/replay`;
    const secondPath = `/api/tournaments/${draft.id}/problems/${second.taskId}/replay`;
    await page.route(`**${secondPath}/events?expectedOwnerId=*`, (route) =>
      route.abort("internetdisconnected"),
    );
    const firstSession = await recordingReady(
      page,
      firstPath,
      `/tournaments/${draft.id}/problems/${first.taskId}`,
      "Submit to contest",
    );
    await replaceCode(page, "// task-one-draft");
    const solution =
      'export function Solve(log: string): boolean { const value = log.toLowerCase().replace(/[^a-z0-9]/g, ""); return value === value.split("").reverse().join(""); }\n// task-one-final';
    await selectLanguage(page, "JavaScript");
    await replaceCode(page, "// task-one-js-draft");
    await selectLanguage(page, "TypeScript");
    await replaceCode(page, solution);
    await expect
      .poll(async () => {
        const saved = await participant.request.post(`${api}${firstPath}/session`, {
          data: { language: "typescript", source_code: "starter" },
        });
        const { drafts } = await saved.json();
        return { ...drafts, typescript: drafts.typescript?.replaceAll("\r\n", "\n") };
      })
      .toMatchObject({ javascript: "// task-one-js-draft", typescript: solution });
    await recordingReady(
      page,
      firstPath,
      `/tournaments/${draft.id}/problems/${first.taskId}`,
      "Submit to contest",
    );
    // When
    await selectLanguage(page, "JavaScript");
    // Then
    await expect(page.locator(".monaco-editor .view-lines").first()).toContainText(
      "task-one-js-draft",
    );
    // When
    await selectLanguage(page, "TypeScript");
    await expect(page.locator(".monaco-editor .view-lines").first()).toContainText(
      "task-one-final",
    );
    const submitted = page.waitForResponse(
      (response) =>
        response
          .url()
          .endsWith(
            `/api/tournaments/${draft.id}/problems/${first.taskId}/submissions`,
          ) && response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Submit to contest", exact: true }).click();
    const submission = await submitted;
    expect(submission.status()).toBe(201);
    await expect(
      page.getByRole("button", { name: "Submit to contest", exact: true }),
    ).toBeEnabled({ timeout: 60_000 });
    await expect(page.getByText(/Verdict: Accepted/)).toBeVisible();
    let acceptedRun!: (id: string) => void;
    let releaseRun!: () => void;
    const firstRun = new Promise<string>((resolve) => {
      acceptedRun = resolve;
    });
    const releaseResponse = new Promise<void>((resolve) => {
      releaseRun = resolve;
    });
    await page.route(
      `**/api/tasks/${first.taskId}/runs`,
      async (route) => {
        const response = await route.fetch();
        expect(response.status()).toBe(202);
        acceptedRun((await response.json()).id);
        await releaseResponse;
        await route.fulfill({ response }).catch(() => {
          // Navigation aborts the browser response after Backend admission.
        });
      },
      { times: 1 },
    );
    await page.getByRole("button", { name: "Run Code", exact: true }).click();
    const firstRunId = await firstRun;
    const openedSecond = page.waitForResponse((response) =>
      new URL(response.url()).pathname.endsWith(`${secondPath}/session`),
    );
    await page.getByRole("link", { name: new RegExp(`2\\. ${second.title}`) }).click();
    const secondSession = await (await openedSecond).json();
    releaseRun();
    await expect(
      page.getByRole("button", { name: "Submit to contest", exact: true }),
    ).toBeEnabled();

    // Then
    expect(secondSession.last_seq).toBe(0);
    expect(secondSession.last_t_ms).toBe(0);
    expect(Date.parse(secondSession.started_at)).toBeGreaterThan(
      Date.parse(firstSession.started_at),
    );
    expect((await participant.request.get(`${api}${firstPath}`)).status()).toBe(409);
    expect(
      (await unrelated.request.get(`${api}${firstPath}?userId=${player.id}`)).status(),
    ).toBe(403);

    // When
    // Deliberate user inactivity must remain visible before the first edit.
    await new Promise((resolve) => setTimeout(resolve, 1300));
    const editor = page.getByRole("textbox", { name: /Editor content/ }).first();
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.insertText("// ");
    let typed = "// ";
    for (const character of "task-two-typed") {
      await page.keyboard.type(character);
      typed += character;
      await expect(page.locator(".monaco-editor .view-lines").first()).toContainText(
        typed,
      );
    }
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.insertText("\nfunction Solve( {");
    const runCreated = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/tasks/${second.taskId}/runs`) &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Run Code", exact: true }).click();
    const secondRunResponse = await runCreated;
    expect(secondRunResponse.ok()).toBe(true);
    const secondRunId = (await secondRunResponse.json()).id;
    await expect(
      page.getByRole("button", { name: "Submit to contest", exact: true }),
    ).toBeEnabled({ timeout: 60_000 });
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+End");
    for (let count = 0; count < 5; count++) await page.keyboard.press("Backspace");
    await page.keyboard.insertText("\n// task-two-pasted\nfunction Solve( {");
    await expect(page.locator(".monaco-editor .view-lines").first()).toContainText(
      "task-two-pasted",
    );
    const pastedCode = (await page
      .locator(".monaco-editor .view-lines")
      .first()
      .textContent())!.replace(/\s/g, "");
    await page.keyboard.press("ControlOrMeta+Z");
    await expect
      .poll(async () =>
        (await page.locator(".monaco-editor .view-lines").first().textContent())?.replace(
          /\s/g,
          "",
        ),
      )
      .not.toBe(pastedCode);
    await page.keyboard.press("ControlOrMeta+Y");
    await expect
      .poll(async () =>
        (await page.locator(".monaco-editor .view-lines").first().textContent())?.replace(
          /\s/g,
          "",
        ),
      )
      .toBe(pastedCode);
    for (const language of ["JavaScript", "TypeScript"]) {
      await selectLanguage(page, language);
    }
    const finalSecondCode = (await page
      .locator(".monaco-editor .view-lines")
      .first()
      .textContent())!.replace(/\s/g, "");
    const secondSubmitted = page.waitForResponse(
      (response) =>
        response
          .url()
          .endsWith(
            `/api/tournaments/${draft.id}/problems/${second.taskId}/submissions`,
          ) && response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Submit to contest", exact: true }).click();
    expect((await secondSubmitted).status()).toBe(201);
    await expect(
      page.getByRole("button", { name: "Submit to contest", exact: true }),
    ).toBeEnabled({ timeout: 60_000 });
    const resumedFirst = page.waitForResponse((response) =>
      new URL(response.url()).pathname.endsWith(`${firstPath}/session`),
    );
    await page.getByRole("link", { name: new RegExp(`1\\. ${first.title}`) }).click();
    const resumed = await (await resumedFirst).json();

    // Then
    expect(resumed.started_at).toBe(firstSession.started_at);
    expect(resumed.last_seq).toBeGreaterThan(0);
    await expect(page.locator(".monaco-editor .view-lines").first()).toContainText(
      "task-one-final",
    );

    // When
    const reloadedFirst = page.waitForResponse((response) =>
      new URL(response.url()).pathname.endsWith(`${firstPath}/session`),
    );
    await page.reload();
    expect((await (await reloadedFirst).json()).started_at).toBe(firstSession.started_at);
    await expect(
      page.getByRole("button", { name: "Submit to contest", exact: true }),
    ).toBeEnabled();
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.insertText("\n// task-one-returned");
    await expect
      .poll(
        async () =>
          (await (await participant.request.get(boardURL)).json()).tournament.status,
        { timeout: 160_000, intervals: [1000] },
      )
      .toBe("completed");

    // When
    await page.unroute(`**${secondPath}/events?expectedOwnerId=*`);
    await page.goto(`/tournaments/${draft.id}/problems/${second.taskId}`);
    await expect
      .poll(
        async () => {
          const saved = await (
            await participant.request.get(`${api}${secondPath}`)
          ).json();
          return (
            saved.timeline?.events.some(
              (event: { type: string }) => event.type === "verdict",
            ) &&
            saved.timeline?.snapshots.some(
              (snapshot: { source_code: string }) =>
                snapshot.source_code.replace(/\s/g, "") === finalSecondCode,
            )
          );
        },
        { timeout: 15_000 },
      )
      .toBe(true);
    // Then
    const persistedSecond = await (
      await participant.request.get(`${api}${secondPath}`)
    ).json();
    expect(persistedSecond.timeline.snapshots[0].t_ms).toBe(0);
    expect(
      persistedSecond.timeline.events.find((event: { type: string }) =>
        ["insert", "delete", "replace"].includes(event.type),
      ).t_ms,
    ).toBeGreaterThanOrEqual(1300);
    expect(
      (await unrelated.request.get(`${api}${firstPath}?userId=${player.id}`)).status(),
    ).toBe(403);
    expect((await fresh.request.get(`${api}${firstPath}`)).status()).toBe(401);
    const persistedFirst = await (
      await participant.request.get(`${api}${firstPath}`)
    ).json();
    expect(
      persistedFirst.timeline.events.some(
        (event: {
          type: string;
          payload: { execution_id: string; received_by: string };
        }) =>
          event.type === "verdict" &&
          event.payload.execution_id === firstRunId &&
          event.payload.received_by === "backend",
      ),
    ).toBe(true);

    // When
    await disableSpeculativePrefetch(fresh);
    expect(
      (
        await fresh.request.post(`${api}/auth/sign-in`, {
          data: { email: player.email, password: player.password },
        })
      ).ok(),
    ).toBe(true);
    const replay = await fresh.newPage();
    await replay.goto(`/tournaments/${draft.id}`);
    await replay
      .getByRole("button", { name: `View results for ${player.username}`, exact: true })
      .click();
    await replay
      .getByRole("link", { name: `Replay 2. ${second.title}`, exact: true })
      .click();

    // Then
    await expect(replay.getByLabel("Playback speed")).toContainText("1×");
    await expect(replay.getByRole("slider")).toHaveValue("0");
    await expect
      .poll(async () =>
        (
          await replay.locator(".monaco-editor .view-lines").first().textContent()
        )?.replace(/\s/g, ""),
      )
      .toBe(secondSession.source_code.replace(/\s/g, ""));
    await expect(replay.locator(".monaco-editor .view-lines").first()).not.toContainText(
      "task-two-typed",
    );
    const events = replay.getByRole("complementary");

    // When
    await events.getByRole("button", { name: /^Run / }).click();

    // Then
    await expect(replay.locator(".monaco-editor .view-lines").first()).toContainText(
      "task-two-typed",
    );
    const originalPosition = await replay.getByRole("slider").inputValue();

    // When
    for (const speed of [2, 4, 8, 1]) {
      await replay.getByLabel("Playback speed").click();
      await replay.getByRole("option", { name: `${speed}×`, exact: true }).click();
      // Then
      await expect(replay.getByRole("slider")).toHaveValue(originalPosition);
    }
    // When
    await events
      .getByRole("button", {
        name: new RegExp(`Compilation Error.*${secondRunId.slice(0, 8)}`),
      })
      .click();

    // Then
    await expect(replay.locator(".monaco-editor .view-lines").first()).toContainText(
      "task-two-typed",
    );

    // When
    await events.getByRole("button", { name: /^Submit / }).click();

    // Then
    await expect(replay.locator(".monaco-editor .view-lines").first()).toContainText(
      "task-two-pasted",
    );

    // When
    await events.getByRole("button", { name: "Events", exact: true }).click();

    // Then
    await expect(events.getByRole("button", { name: /^Submit / })).toHaveCount(0);

    // When
    await events.getByRole("button", { name: "Events", exact: true }).click();
    await replay.getByRole("slider").press("End");
    await expect
      .poll(async () =>
        (
          await replay.locator(".monaco-editor .view-lines").first().textContent()
        )?.replace(/\s/g, ""),
      )
      .toBe(finalSecondCode);
    await replay.screenshot({
      path: testInfo.outputPath("second-task-replay.png"),
      fullPage: true,
    });
    await replay
      .getByRole("navigation", { name: "Replay problems" })
      .getByRole("link", { name: `1. ${first.title}`, exact: true })
      .click();
    await expect(replay.getByRole("slider")).toHaveValue("0");
    await replay.getByRole("slider").press("End");

    // Then
    await expect(replay.locator(".monaco-editor .view-lines").first()).toContainText(
      "task-one-returned",
    );
    await expect(
      replay
        .getByRole("complementary")
        .getByRole("button", { name: /Compilation Error/ }),
    ).toHaveCount(0);
    await replay.screenshot({
      path: testInfo.outputPath("first-task-replay.png"),
      fullPage: true,
    });
  } finally {
    await owner.close();
    await participant.close();
    await unrelated.close();
    await fresh.close();
  }
});

test("practice Monaco run and submit stay independent of replay recording", async ({
  page,
}) => {
  // Given
  const player = await actor(page.context());
  const replayRequests: string[] = [];
  const errors: string[] = [];
  page.on("request", (request) => {
    if (/\/replay\/(session|events|snapshots)$/.test(new URL(request.url()).pathname))
      replayRequests.push(request.url());
  });
  page.on("pageerror", (error) => errors.push(error.message));

  // When
  await openAsPlayer(page, "/challenges/mirror-log", player.username);
  await page.getByLabel("Language", { exact: true }).click();
  await page.getByRole("option", { name: "JavaScript", exact: true }).click();
  await replaceCode(
    page,
    'function Solve(log) { const value = String(log).toLowerCase().replace(/[^a-z0-9]/g, ""); return value === [...value].reverse().join(""); }',
  );
  await page.getByRole("button", { name: "Run Code", exact: true }).click();

  // Then
  await expect(page.locator("pre").filter({ hasText: "Verdict: Accepted" })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByRole("button", { name: "Submit", exact: true })).toBeEnabled();

  // When
  const submitted = page.waitForResponse(
    (response) =>
      /\/api\/tasks\/[^/]+\/submissions$/.test(response.url()) &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  const response = await submitted;

  // Then
  expect(response.status()).toBe(201);
  const submission = await response.json();
  expect(submission.tournament_id).toBeUndefined();
  expect(submission.match_id).toBeUndefined();
  await expect(
    page.locator("pre").filter({ hasText: "Submit status: Finished" }),
  ).toContainText("Verdict: Accepted", { timeout: 60_000 });
  expect(replayRequests).toEqual([]);
  expect(errors).toEqual([]);
});
