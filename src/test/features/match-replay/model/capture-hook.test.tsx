import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openReplaySession } from "@/entities/match/client";
import { managementRequest, ManagementError } from "@/shared/api/management";
import { useReplayCapture } from "@/features/match-replay/model/capture/useReplayCapture";
import { ReplayRecorder } from "@/features/match-replay/model/capture/recorder";

import { installReplayOwnership } from "@/test/helpers/replay-ownership";

let restoreOwnership: () => void;

vi.mock("@/entities/match/client", () => ({ openReplaySession: vi.fn() }));
vi.mock("@/shared/api/management", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@/shared/api/management")),
  managementRequest: vi.fn(),
}));
const session = {
  version: 2,
  started_at: "2026-01-01T10:00:00Z",
  elapsed_ms: 0,
  last_seq: 0,
  last_t_ms: 0,
  language: "python",
  source_code: "initial",
};
const path = "/tournaments/contest/problems/task/replay";
const storageKey = `codefight:replay:${path}:player`;
function params() {
  return {
    scopePath: path,
    viewerId: "player",
    enabled: true,
    language: "python",
    sourceCode: "initial",
    onRestore: vi.fn(),
    onAccessError: vi.fn(),
  };
}
beforeEach(() => {
  vi.resetAllMocks();
  restoreOwnership = installReplayOwnership();
  vi.useFakeTimers();
  localStorage.clear();
  vi.mocked(openReplaySession).mockResolvedValue(session);
  vi.mocked(managementRequest).mockResolvedValue({});
});
afterEach(() => {
  vi.useRealTimers();
  restoreOwnership();
});

describe("useReplayCapture", () => {
  it("binds session, edits and checkpoints to the viewer who owns the local queue", async () => {
    const { result } = renderHook(() => useReplayCapture(params()));
    await act(async () => {});
    expect(openReplaySession).toHaveBeenCalledWith(
      path,
      "player",
      expect.anything(),
      expect.any(AbortSignal),
    );
    const recorder = result.current.recorder.current!;
    recorder.change("my draft");
    await act(async () => recorder.finish());
    expect(vi.mocked(managementRequest).mock.calls.map(([url]) => url)).toEqual([
      `${path}/events?expectedOwnerId=player`,
      `${path}/snapshots?expectedOwnerId=player`,
    ]);
  });

  it.each(["ack", "denied"])(
    "keeps the shared outbox and original pauses through ownership transfer, reload and a late %s",
    async (late) => {
      // Given
      let settle!: () => void;
      vi.mocked(managementRequest).mockImplementationOnce(
        () =>
          new Promise((resolve, reject) => {
            settle = () =>
              late === "ack"
                ? resolve({})
                : reject(new ManagementError("Old session", 401));
          }),
      );
      const firstOptions = params();
      const first = renderHook(() => useReplayCapture(firstOptions));
      await act(async () => {});
      const oldRecorder = first.result.current.recorder.current!;
      await act(async () => vi.advanceTimersByTimeAsync(1000));
      oldRecorder.change("first edit");
      await act(async () => vi.advanceTimersByTimeAsync(3000));
      oldRecorder.change("second edit");
      const saved = localStorage.getItem(storageKey);
      const secondOptions = params();
      const second = renderHook(() => useReplayCapture(secondOptions));
      await act(async () => {});
      // Then
      expect(second.result.current.takeOver).toBeTypeOf("function");
      expect(second.result.current.recorder.current).toBeNull();
      expect(localStorage.getItem(storageKey)).toBe(saved);
      expect(openReplaySession).toHaveBeenCalledOnce();
      // When
      vi.mocked(managementRequest).mockResolvedValue({});
      vi.mocked(openReplaySession).mockResolvedValue({ ...session, elapsed_ms: 6000 });
      await act(async () => vi.advanceTimersByTimeAsync(2000));
      await act(async () => second.result.current.takeOver!());
      // Then
      expect(first.result.current.recorder.current).toBeNull();
      expect(first.result.current.takeOver).toBeTypeOf("function");
      expect(secondOptions.onRestore).toHaveBeenCalledWith("python", "second edit", {
        python: "second edit",
      });
      const delivered = vi
        .mocked(managementRequest)
        .mock.calls.filter(([url]) => url.endsWith("/events?expectedOwnerId=player"))
        .at(-1)![1]!.body as { events: Array<{ t_ms: number }> };
      expect(delivered.events.map((event) => event.t_ms)).toEqual([1000, 4000]);
      const transferred = localStorage.getItem(storageKey);
      // When
      await act(async () => settle());
      oldRecorder.change("late edit from the previous writer");
      await oldRecorder.finish();
      first.unmount();
      const reloadedOptions = params();
      const reloaded = renderHook(() => useReplayCapture(reloadedOptions));
      await act(async () => {});
      // Then
      expect(localStorage.getItem(storageKey)).toBe(transferred);
      expect(reloaded.result.current.recorder.current).toBeNull();
      expect(firstOptions.onAccessError).not.toHaveBeenCalled();
      // When
      second.unmount();
      await act(async () => {});
      // Then
      expect(reloadedOptions.onRestore).toHaveBeenCalledWith("python", "second edit", {
        python: "second edit",
      });
      expect(reloaded.result.current.recorder.current).not.toBeNull();
      expect(localStorage.getItem(storageKey)).toBe(transferred);
    },
  );

  it.each([404, 400, 422, 429, 500])(
    "unlocks the workspace when session initialization fails with HTTP %s",
    async (status) => {
      // Given
      const options = params();
      vi.mocked(openReplaySession).mockRejectedValue(
        new ManagementError("Unavailable", status),
      );
      const { result } = renderHook(() => useReplayCapture(options));
      // When
      await act(async () => {});
      await act(async () => vi.advanceTimersByTimeAsync(10000));
      // Then
      expect(result.current.initializing).toBe(false);
      expect(result.current.recorder.current).toBeNull();
      expect(result.current.error).toContain("continue solving");
      expect(options.onRestore).not.toHaveBeenCalled();
      expect(options.onAccessError).not.toHaveBeenCalled();
      expect(openReplaySession).toHaveBeenCalledOnce();
    },
  );

  it("unlocks after a stalled session request and ignores its late editor restore", async () => {
    // Given
    let resolve!: (value: typeof session) => void;
    vi.mocked(openReplaySession).mockReturnValueOnce(
      new Promise((yes) => {
        resolve = yes;
      }),
    );
    const options = params();
    const { result } = renderHook(() => useReplayCapture(options));
    // When
    await act(async () => vi.advanceTimersByTimeAsync(8000));
    await act(async () => resolve(session));
    // Then
    expect(result.current.initializing).toBe(false);
    expect(options.onRestore).not.toHaveBeenCalled();
    expect(result.current.recorder.current).toBeNull();
  });

  it.each([401, 403])(
    "revokes access when the initial session request returns HTTP %s",
    async (status) => {
      // Given
      const options = params();
      localStorage.setItem(storageKey, "private");
      vi.mocked(openReplaySession).mockRejectedValue(
        new ManagementError("Denied", status),
      );
      const { result } = renderHook(() => useReplayCapture(options));
      // When
      await act(async () => {});
      // Then
      expect(options.onAccessError).toHaveBeenCalledOnce();
      expect(localStorage.getItem(storageKey)).toBeNull();
      expect(result.current.recorder.current).toBeNull();
    },
  );

  it("retries a transient delivery failure with identical buffered edits", async () => {
    // Given
    vi.mocked(managementRequest)
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValue({});
    const { result } = renderHook(() => useReplayCapture(params()));
    await act(async () => {});
    result.current.recorder.current!.change("edited");
    // When
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    // Then
    expect(result.current.error).toContain("unsent changes");
    const first = vi.mocked(managementRequest).mock.calls[0][1]!.body;
    // When
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    // Then
    expect(vi.mocked(managementRequest).mock.calls[1][1]!.body).toEqual(first);
    expect(result.current.error).toBeNull();
  });

  it.each([401, 403])(
    "revokes private buffering and ignores later edits after HTTP %s",
    async (status) => {
      // Given
      const options = params();
      vi.mocked(managementRequest).mockRejectedValue(
        new ManagementError("Denied", status),
      );
      const { result } = renderHook(() => useReplayCapture(options));
      await act(async () => {});
      const recorder = result.current.recorder.current!;
      recorder.change("private edit");
      // When
      await act(async () => vi.advanceTimersByTimeAsync(2000));
      recorder.change("late edit");
      await act(async () => vi.advanceTimersByTimeAsync(10000));
      // Then
      expect(options.onAccessError).toHaveBeenCalledOnce();
      expect(localStorage.getItem(storageKey)).toBeNull();
      expect(recorder.state.sourceCode).toBe("");
      expect(managementRequest).toHaveBeenCalledOnce();
    },
  );

  it("recovers pending delivery after completion without recording new edits or restoring the editor", async () => {
    // Given
    const pending = new ReplayRecorder(
      storageKey,
      { language: "python", sourceCode: "initial" },
      { events: vi.fn(), snapshot: vi.fn() },
      localStorage,
      () => 0,
      Date.parse(session.started_at),
      session,
    );
    pending.change("buffered before deadline");
    const options = { ...params(), enabled: false, recover: true };
    // When
    const { result } = renderHook(() => useReplayCapture(options));
    await act(async () => {});
    // Then
    expect(managementRequest).toHaveBeenCalledWith(
      `${path}/events?expectedOwnerId=player`,
      expect.objectContaining({ keepalive: true }),
    );
    expect(result.current.recorder.current).toBeNull();
    expect(result.current.initializing).toBe(false);
    expect(options.onRestore).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(storageKey)!).pending).toEqual([]);
  });

  it("ignores a late initialization after changing task scope", async () => {
    // Given
    let resolve!: (value: typeof session) => void;
    vi.mocked(openReplaySession).mockReturnValueOnce(
      new Promise((yes) => {
        resolve = yes;
      }),
    );
    const first = params();
    const second = { ...params(), scopePath: "/second", onRestore: vi.fn() };
    const { rerender } = renderHook((options) => useReplayCapture(options), {
      initialProps: first,
    });
    // When
    rerender(second);
    await act(async () => resolve(session));
    // Then
    expect(first.onRestore).not.toHaveBeenCalled();
    expect(second.onRestore).toHaveBeenCalledOnce();
  });
});
