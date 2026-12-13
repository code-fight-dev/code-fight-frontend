import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getChallengeByTaskId } from "@/entities/challenge/client";
import { useContestActivity } from "@/views/challenges/model/useContestActivity";
import { getContestProblemActivity } from "@/features/tournament-play/model/contestActivity";
import { createChallengeFixture } from "@/test/fixtures/challenge";
import { createSubmissionSummaryFixture } from "@/test/features/challenge-execution/model/fixtures";
import { ManagementError } from "@/shared/api/management";
import { createDeferred } from "@/test/helpers/deferred";
import type { Challenge } from "@/entities/challenge";
import { REQUEST_TIMEOUT_MS } from "@/shared/api/requestDeadline";

vi.mock("@/entities/challenge/client", () => ({ getChallengeByTaskId: vi.fn() }));
const history = [
  createSubmissionSummaryFixture({
    tournamentId: "cup",
    verdict: "accepted",
    status: "finished",
  }),
];
async function mockRealTaskRequests() {
  const api = await vi.importActual<{
    getChallengeByTaskId: typeof getChallengeByTaskId;
  }>("@/entities/challenge/client");
  vi.mocked(getChallengeByTaskId).mockImplementation(api.getChallengeByTaskId);
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getChallengeByTaskId).mockImplementation(async (taskId) =>
    createChallengeFixture({ taskId, submissionHistory: history }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("recent contest problem activity", () => {
  it.each(["fetch", "body"])(
    "times out a stalled %s and retries scoped activity",
    async (stage) => {
      // Given
      vi.useFakeTimers();
      await mockRealTaskRequests();
      const late = createDeferred<Response>();
      const body = createDeferred<unknown>();
      const fetch = vi
        .fn()
        .mockReturnValueOnce(
          stage === "fetch"
            ? late.promise
            : Promise.resolve({
                ok: true,
                status: 200,
                json: () => body.promise,
              }),
        )
        .mockImplementation(async () =>
          Response.json({
            task: createChallengeFixture({ submissionHistory: history }),
          }),
        );
      vi.stubGlobal("fetch", fetch);
      const { result } = renderHook(() => useContestActivity("cup", ["task-1"], "alice"));
      expect(result.current.loading).toBe(true);

      // When
      await act(async () => vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS));

      // Then
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBe("The request timed out. Please try again.");
      expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);

      // When
      await act(() => result.current.refresh());
      await act(async () => {
        late.resolve(Response.json({ task: createChallengeFixture() }));
        body.resolve({ task: createChallengeFixture() });
      });

      // Then
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBe("");
      expect(result.current.progress["task-1"].solved).toBe(true);
      expect(fetch).toHaveBeenCalledTimes(2);
      for (const [url] of fetch.mock.calls) {
        expect(new URL(url).pathname).toBe("/api/tasks/id/task-1");
        expect(new URL(url).searchParams.get("tournamentId")).toBe("cup");
      }
    },
  );

  it("cancels the shared request and its deadline on unmount", async () => {
    // Given
    vi.useFakeTimers();
    await mockRealTaskRequests();
    const fetch = vi.fn().mockReturnValue(createDeferred<Response>().promise);
    vi.stubGlobal("fetch", fetch);
    const { unmount } = renderHook(() => useContestActivity("cup", ["task-1"], "alice"));
    const signal = fetch.mock.calls[0][1].signal;

    // When
    unmount();
    await act(async () => {});

    // Then
    expect(signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([401, 403])(
    "clears activity when the scoped HTTP request returns %s",
    async (status) => {
      // Given
      await mockRealTaskRequests();
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({ task: createChallengeFixture({ submissionHistory: history }) }),
        )
        .mockResolvedValueOnce(Response.json({ error: "Access lost" }, { status }));
      vi.stubGlobal("fetch", fetch);
      const { result } = renderHook(() => useContestActivity("cup", ["task-1"], "alice"));
      await waitFor(() => expect(result.current.progress["task-1"]?.solved).toBe(true));

      // When
      await act(() => result.current.refresh());
      act(() => result.current.observe("task-1", history));
      await act(() => result.current.refresh());

      // Then
      expect(result.current.accessError).toBe(status);
      expect(result.current.loading).toBe(false);
      expect(result.current.progress).toEqual({});
      expect(fetch).toHaveBeenCalledTimes(2);
    },
  );

  it("excludes accepted practice, duel and other-contest attempts", () => {
    // Given
    const accepted = createSubmissionSummaryFixture({ verdict: "accepted" });

    // When
    const unrelatedActivity = getContestProblemActivity(
      [
        accepted,
        { ...accepted, matchId: "match", tournamentId: "cup" },
        { ...accepted, tournamentId: "other" },
      ],
      "cup",
    );

    // Then
    expect(unrelatedActivity).toEqual({
      solved: false,
      attempted: false,
      pending: false,
    });
    expect(
      getContestProblemActivity(
        [
          ...history,
          createSubmissionSummaryFixture({
            tournamentId: "cup",
            status: "queued",
            verdict: undefined,
          }),
        ],
        "cup",
      ),
    ).toEqual({ solved: true, attempted: true, pending: true });
    expect(
      getContestProblemActivity(
        [
          createSubmissionSummaryFixture({
            tournamentId: "cup",
            verdict: "wrong_answer",
            status: "finished",
          }),
        ],
        "cup",
      ),
    ).toEqual({ solved: false, attempted: true, pending: false });
  });
  it("loads once for the same problem set and observes the existing editor poll", async () => {
    // Given
    const { result, rerender } = renderHook(() =>
      useContestActivity("cup", ["task-1", "task-2"], "alice"),
    );

    await waitFor(() => expect(result.current.progress["task-1"]?.solved).toBe(true));

    // When
    rerender();

    // Then
    expect(getChallengeByTaskId).toHaveBeenCalledTimes(2);

    // When
    act(() =>
      result.current.observe("task-2", [
        createSubmissionSummaryFixture({
          tournamentId: "cup",
          status: "queued",
          verdict: undefined,
        }),
      ]),
    );

    // Then
    expect(result.current.progress["task-2"].pending).toBe(true);
  });
  it("does not request private activity without a registered viewer", () => {
    // When
    renderHook(() => useContestActivity("cup", ["task-1"]));

    // Then
    expect(getChallengeByTaskId).not.toHaveBeenCalled();
  });
  it.each([401, 403])("clears private flags after HTTP %s", async (status) => {
    // Given
    const { result } = renderHook(() => useContestActivity("cup", ["task-1"], "alice"));

    await waitFor(() => expect(result.current.progress["task-1"]?.solved).toBe(true));

    // When
    vi.mocked(getChallengeByTaskId).mockRejectedValue(
      new ManagementError("Access lost", status),
    );
    await act(() => result.current.refresh());

    // Then
    expect(result.current.progress).toEqual({});
    expect(result.current.error).toBe("Access lost");
  });
  it("keeps confirmed activity after a network error and supports retry", async () => {
    // Given
    const { result } = renderHook(() => useContestActivity("cup", ["task-1"], "alice"));

    await waitFor(() => expect(result.current.progress["task-1"]?.solved).toBe(true));

    // When
    vi.mocked(getChallengeByTaskId).mockRejectedValueOnce(new Error("Offline"));
    await act(() => result.current.refresh());

    // Then
    expect(vi.mocked(getChallengeByTaskId).mock.calls.at(-1)![1]!.aborted).toBe(true);
    expect(result.current.progress["task-1"].solved).toBe(true);

    // When
    await act(() => result.current.refresh());

    // Then
    expect(result.current.error).toBe("");
  });
  it("aborts a late result on account changes and hides the previous account's flags", async () => {
    // Given
    const late = createDeferred<Challenge | null>();

    // When
    const { result, rerender } = renderHook(
      ({ viewerId }) => useContestActivity("cup", ["task-1"], viewerId),
      { initialProps: { viewerId: "alice" } },
    );

    // Then
    await waitFor(() => expect(result.current.progress["task-1"]?.solved).toBe(true));

    // When
    vi.mocked(getChallengeByTaskId)
      .mockReturnValueOnce(late.promise)
      .mockResolvedValueOnce(
        createChallengeFixture({ taskId: "task-1", submissionHistory: [] }),
      );
    let loading: Promise<void>;
    act(() => {
      loading = result.current.refresh();
    });
    const signal = vi.mocked(getChallengeByTaskId).mock.calls.at(-1)![1]!;
    rerender({ viewerId: "bob" });

    // Then
    expect(signal.aborted).toBe(true);
    expect(result.current.progress).toEqual({});

    // When
    await act(async () => {
      late.resolve(createChallengeFixture({ submissionHistory: history }));
      await loading;
    });

    // Then
    await waitFor(() =>
      expect(result.current.progress["task-1"]).toEqual({
        solved: false,
        attempted: false,
        pending: false,
      }),
    );
  });

  it("keeps editor verdicts observed after a refresh began while loading other problems", async () => {
    // Given
    const first = createDeferred<Challenge | null>();
    const second = createDeferred<Challenge | null>();
    vi.mocked(getChallengeByTaskId).mockImplementation((id) =>
      id === "task-1" ? first.promise : second.promise,
    );

    // When
    const { result } = renderHook(() =>
      useContestActivity("cup", ["task-1", "task-2"], "alice"),
    );
    act(() => result.current.observe("task-1", history));
    const pending = [
      createSubmissionSummaryFixture({
        tournamentId: "cup",
        status: "queued",
        verdict: undefined,
      }),
    ];
    await act(async () => {
      first.resolve(
        createChallengeFixture({ taskId: "task-1", submissionHistory: pending }),
      );
      second.resolve(
        createChallengeFixture({ taskId: "task-2", submissionHistory: pending }),
      );
    });

    // Then
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.progress["task-1"]).toEqual({
      solved: true,
      attempted: true,
      pending: false,
    });
    expect(result.current.progress["task-2"]).toEqual({
      solved: false,
      attempted: true,
      pending: true,
    });
  });

  it.each([401, 403])(
    "does not restore activity through late responses, observe or retry after HTTP %s",
    async (status) => {
      // Given
      const { result, rerender } = renderHook(
        ({ ids }) => useContestActivity("cup", ids, "alice"),
        { initialProps: { ids: ["task-1", "task-2"] } },
      );

      await waitFor(() => expect(result.current.progress["task-1"]?.solved).toBe(true));
      const first = createDeferred<Challenge | null>();
      const late = createDeferred<Challenge | null>();

      // When
      vi.mocked(getChallengeByTaskId).mockImplementation((id) =>
        id === "task-1" ? first.promise : late.promise,
      );
      const observe = result.current.observe;
      let loading: Promise<void>;
      act(() => {
        loading = result.current.refresh();
      });
      const signal = vi.mocked(getChallengeByTaskId).mock.calls.at(-1)![1]!;
      await act(async () => {
        first.reject(new ManagementError("Access lost", status));
        await loading;
      });

      // Then
      expect(signal.aborted).toBe(true);
      expect(result.current.progress).toEqual({});
      expect(result.current.accessError).toBe(status);

      // When
      await act(async () => {
        late.resolve(
          createChallengeFixture({ taskId: "task-2", submissionHistory: history }),
        );
        observe("task-1", history);
        result.current.observe("task-2", history);
        await result.current.refresh();
      });
      rerender({ ids: ["task-1"] });
      await act(() => result.current.refresh());

      // Then
      expect(result.current.progress).toEqual({});
      expect(getChallengeByTaskId).toHaveBeenCalledTimes(4);
    },
  );

  it("clears activity when the editor reports access loss during an in-flight load", async () => {
    // Given
    const late = createDeferred<Challenge | null>();
    vi.mocked(getChallengeByTaskId).mockReturnValue(late.promise);

    // When
    const { result } = renderHook(() => useContestActivity("cup", ["task-1"], "alice"));
    act(() => result.current.observe("task-1", history));

    // Then
    expect(result.current.progress["task-1"].solved).toBe(true);

    // When
    act(() => result.current.rejectAccess(new ManagementError("Session expired", 401)));
    await act(async () => {
      late.resolve(
        createChallengeFixture({ taskId: "task-1", submissionHistory: history }),
      );
    });
    act(() => result.current.observe("task-1", history));

    // Then
    expect(result.current.progress).toEqual({});
    expect(result.current.loading).toBe(false);
  });

  it("rejects callbacks belonging to an earlier session even after returning to the same account", async () => {
    // Given
    const { result, rerender } = renderHook(
      ({ viewerId }) => useContestActivity("cup", ["task-1"], viewerId),
      { initialProps: { viewerId: "alice" } },
    );

    await waitFor(() => expect(result.current.progress["task-1"]?.solved).toBe(true));
    const oldObserve = result.current.observe;

    // When
    rerender({ viewerId: "bob" });

    // Then
    await waitFor(() => expect(result.current.loading).toBe(false));

    // When
    rerender({ viewerId: "alice" });

    // Then
    await waitFor(() => expect(result.current.progress["task-1"]?.solved).toBe(true));

    // When
    act(() => oldObserve("task-1", []));

    // Then
    expect(result.current.progress["task-1"].solved).toBe(true);
  });

  it("recognizes a late permission failure even after a parallel network error", async () => {
    // Given
    const { result } = renderHook(() =>
      useContestActivity("cup", ["task-1", "task-2"], "alice"),
    );

    await waitFor(() => expect(result.current.progress["task-1"]?.solved).toBe(true));
    const first = createDeferred<Challenge | null>();
    const denied = createDeferred<Challenge | null>();

    // When
    vi.mocked(getChallengeByTaskId).mockImplementation((id) =>
      id === "task-1" ? first.promise : denied.promise,
    );
    let loading: Promise<void>;
    act(() => {
      loading = result.current.refresh();
    });
    await act(async () => {
      first.reject(new Error("Offline"));
      await loading;
    });

    // Then
    expect(result.current.progress["task-1"].solved).toBe(true);

    // When
    await act(async () => {
      denied.reject(new ManagementError("Access lost", 403));
    });

    // Then
    expect(result.current.progress).toEqual({});

    // When
    act(() => result.current.observe("task-1", history));

    // Then
    expect(result.current.progress).toEqual({});
  });
});
