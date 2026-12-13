import { afterEach, describe, expect, it, vi } from "vitest";
import { getPracticeSubmissions, getPracticeSummary } from "@/entities/viewer";
import { ManagementError } from "@/shared/api/management";
import {
  createPracticeSubmissionFixture,
  createPracticeSummaryFixture,
  createRepeatedPracticeFixture,
} from "@/test/fixtures/practice";

afterEach(() => vi.unstubAllGlobals());

function respond(body: Record<string, unknown>, status = 200) {
  const fetch = vi
    .fn()
    .mockResolvedValue(Response.json({ ownerId: "owner", ...body }, { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("private practice API contract", () => {
  it("retains authoritative distinct-task totals despite repeated attempts and language overlap", async () => {
    const { summary } = createRepeatedPracticeFixture();
    const fetch = respond(summary);
    const controller = new AbortController();
    expect(await getPracticeSummary("owner", controller.signal)).toEqual({
      ...summary,
      ownerId: "owner",
    });
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/api/practice/summary"),
      expect.objectContaining({
        credentials: "include",
        cache: "no-store",
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it.each(["other", undefined])(
    "rejects a changed or missing owner (%s) before appending a page",
    async (ownerId) => {
      respond({ ...createPracticeSummaryFixture(), ownerId });
      await expect(getPracticeSummary("owner")).rejects.toMatchObject({ status: 403 });
      respond({ items: [createPracticeSubmissionFixture()], ownerId });
      await expect(getPracticeSubmissions("owner", "next")).rejects.toMatchObject({
        status: 403,
      });
    },
  );

  it("accepts an empty practice summary", async () => {
    const summary = createPracticeSummaryFixture();
    respond(summary);
    expect(await getPracticeSummary("owner")).toEqual({ ...summary, ownerId: "owner" });
  });

  it("sends an opaque cursor and fixed limit without a profile/user parameter", async () => {
    const page = {
      items: [createPracticeSubmissionFixture({ verdict: null, status: "processing" })],
      nextCursor: "next-page",
    };
    const fetch = respond(page);
    expect(await getPracticeSubmissions("owner", "opaque+/cursor=")).toEqual({
      ...page,
      ownerId: "owner",
    });
    const url = new URL(fetch.mock.calls[0][0]);
    expect(url.pathname).toBe("/api/practice/submissions");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      limit: "20",
      cursor: "opaque+/cursor=",
    });
  });

  it("accepts the final empty history page", async () => {
    respond({ items: [] });
    expect(await getPracticeSubmissions("owner")).toEqual({
      items: [],
      ownerId: "owner",
    });
  });

  it.each([401, 403])(
    "preserves access failure %s for both endpoints",
    async (status) => {
      respond({ error: { message: "Access denied" } }, status);
      await expect(getPracticeSummary("owner")).rejects.toMatchObject({
        name: "ManagementError",
        status,
      });
      await expect(getPracticeSubmissions("owner")).rejects.toBeInstanceOf(
        ManagementError,
      );
    },
  );

  it.each([
    { totals: { submissions: 3, attemptedTasks: -1, solvedTasks: 1 } },
    {
      byDifficulty: [
        { key: "easy", attemptedTasks: 1, solvedTasks: "1", availableTasks: 8 },
      ],
    },
    { byCategory: null },
    {
      byLanguage: [
        {
          language: "python",
          submissions: 1.5,
          acceptedSubmissions: 1,
          attemptedTasks: 1,
          solvedTasks: 1,
        },
      ],
    },
  ])("rejects malformed summary values: %j", async (invalid) => {
    respond({ ...createPracticeSummaryFixture(), ...invalid });
    await expect(getPracticeSummary("owner")).rejects.toThrow(
      "Invalid practice summary response",
    );
  });

  it.each([{ verdict: 1 }, { submittedAt: "yesterday" }, { taskTitle: null }])(
    "rejects malformed history entries: %j",
    async (invalid) => {
      respond({ items: [{ ...createPracticeSubmissionFixture(), ...invalid }] });
      await expect(getPracticeSubmissions("owner")).rejects.toThrow(
        "Invalid practice submissions response",
      );
    },
  );

  it("rejects an invalid cursor response", async () => {
    respond({ items: [], nextCursor: 3 });
    await expect(getPracticeSubmissions("owner")).rejects.toThrow(
      "Invalid practice submissions response",
    );
  });
});
