import { afterEach, describe, expect, it, vi } from "vitest";

import { getChallengeByTaskId } from "@/entities/challenge/client";
import { ManagementError } from "@/shared/api/management";
import { REQUEST_TIMEOUT_MS, RequestTimeoutError } from "@/shared/api/requestDeadline";
import { createDeferred } from "@/test/helpers/deferred";

function createTaskPayload(overrides: Record<string, unknown> = {}) {
  return {
    id: "task-1",
    taskId: "task-1",
    slug: "two-sum",
    title: "Two Sum",
    supportedLanguages: ["javascript"],
    ...overrides,
  };
}

describe("challenge client api: getChallengeByTaskId", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("throws when task id is empty", async () => {
    await expect(getChallengeByTaskId("   ")).rejects.toThrow("Task id is required");
  });

  it("returns null when backend responds with 404", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getChallengeByTaskId("task-1")).resolves.toBeNull();
  });

  it("throws backend error message when request fails", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "Challenge unavailable" }), {
        status: 500,
        headers: {
          "Content-Type": "application/json",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(getChallengeByTaskId("task-1")).rejects.toThrow("Challenge unavailable");
  });

  it.each([401, 403])(
    "preserves HTTP %s and request metadata for access handling",
    async (status) => {
      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockResolvedValue(
            Response.json(
              { error: "Access denied" },
              { status, headers: { "X-Request-ID": "request-1" } },
            ),
          ),
      );
      const request = getChallengeByTaskId("task-1");
      await expect(request).rejects.toBeInstanceOf(ManagementError);
      await expect(request).rejects.toMatchObject({
        status,
        message: "Access denied",
        requestId: "request-1",
      });
    },
  );

  it("falls back to default error when response body is invalid", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("broken", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getChallengeByTaskId("task-1")).rejects.toThrow(
      "Failed to fetch challenge",
    );
  });

  it("returns null when challenge payload is invalid or has no supported languages", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ task: { id: "task-1" } }), {
          status: 200,
          headers: {
            "Content-Type": "application/json",
          },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            task: createTaskPayload({
              supportedLanguages: [],
            }),
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
            },
          },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(getChallengeByTaskId("task-1")).resolves.toBeNull();
    await expect(getChallengeByTaskId("task-1")).resolves.toBeNull();
  });

  it("returns parsed challenge and forwards request options", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ task: createTaskPayload() }), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const signal = new AbortController().signal;
    const result = await getChallengeByTaskId("  task-1  ", signal);

    expect(result).toMatchObject({
      id: "task-1",
      slug: "two-sum",
      title: "Two Sum",
      supportedLanguages: ["javascript"],
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/tasks/id/task-1"),
      {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        signal: expect.any(AbortSignal),
      },
    );
  });

  it.each(["fetch", "body"])(
    "bounds a stalled %s with the request deadline",
    async (stage) => {
      // Given
      vi.useFakeTimers();
      const stalled = createDeferred<Response>();
      const fetchMock = vi.fn().mockReturnValue(stalled.promise);
      if (stage === "body") {
        fetchMock.mockResolvedValue({
          ok: true,
          status: 200,
          json: () => createDeferred<unknown>().promise,
        });
      }
      vi.stubGlobal("fetch", fetchMock);
      const request = getChallengeByTaskId("task-1");
      const rejected = expect(request).rejects.toBeInstanceOf(RequestTimeoutError);

      // When
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);

      // Then
      await rejected;
      expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    },
  );

  it.each(["fetch", "body"])("preserves caller cancellation during %s", async (stage) => {
    // Given
    const controller = new AbortController();
    const reason = new Error("Navigation cancelled");
    const body = createDeferred<unknown>();
    const fetchMock = vi.fn().mockReturnValue(createDeferred<Response>().promise);
    if (stage === "body") {
      fetchMock.mockResolvedValue({ ok: true, status: 200, json: () => body.promise });
    }
    vi.stubGlobal("fetch", fetchMock);
    const request = getChallengeByTaskId("task-1", controller.signal);
    const rejected = expect(request).rejects.toBe(reason);
    await Promise.resolve();

    // When
    controller.abort(reason);

    // Then
    await rejected;
    expect(fetchMock.mock.calls[0][1].signal.reason).toBe(reason);
  });

  it("requests tournament-scoped history without changing practice requests", async () => {
    // Given
    const fetchMock = vi
      .fn()
      .mockImplementation(async () => Response.json({ task: createTaskPayload() }));
    vi.stubGlobal("fetch", fetchMock);

    // When
    await getChallengeByTaskId("task-1", undefined, "contest/one");
    await getChallengeByTaskId("task-1");

    // Then
    expect(fetchMock.mock.calls[0][0]).toMatch(
      /\/api\/tasks\/id\/task-1\?tournamentId=contest%2Fone$/,
    );
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/api\/tasks\/id\/task-1$/);
  });
});
