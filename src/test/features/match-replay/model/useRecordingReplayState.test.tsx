import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getReplayRecording, type ReplayRecording } from "@/entities/match/client";
import { useRecordingReplayState } from "@/features/match-replay/model/useRecordingReplayState";
import { ManagementError } from "@/shared/api/management";

const session = vi.hoisted(() => ({
  viewer: { id: "player-1" } as { id: string } | null,
  isSigningOut: false,
}));
vi.mock("@/entities/viewer", () => ({ useViewerSession: () => session }));
vi.mock("@/entities/match/client", () => ({ getReplayRecording: vi.fn() }));

function recording(): ReplayRecording {
  return {
    player: { id: "player-1", username: "alice", displayName: "Alice", avatarUrl: "" },
    track: { userId: "player-1", startedAt: "2026-01-01T10:00:00Z", durationMs: 180000 },
    timeline: {
      version: 2,
      durationMs: 180000,
      submissions: [],
      events: [],
      snapshots: [
        {
          userId: "player-1",
          seq: 0,
          tMs: 0,
          language: "python",
          sourceCode: "private code",
        },
      ],
    },
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}
beforeEach(() => {
  vi.resetAllMocks();
  session.viewer = { id: "player-1" };
  session.isSigningOut = false;
});

describe("useRecordingReplayState", () => {
  it("preserves source position 02:15 when changing every supported speed", async () => {
    // Given
    vi.mocked(getReplayRecording).mockResolvedValue(recording());
    const { result } = renderHook(() => useRecordingReplayState("/recording"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    // When
    act(() => result.current.seekToTime(135000));
    for (const speed of [2, 4, 8, 1]) {
      act(() => result.current.setPlaybackSpeed(speed));
      // Then
      expect(result.current.currentTimeMs).toBe(135000);
      expect(result.current.playbackSpeed).toBe(speed);
    }
  });

  it("cannot restore a previous task's private code from a late response", async () => {
    // Given
    const stale = deferred<ReplayRecording>();
    vi.mocked(getReplayRecording)
      .mockReturnValueOnce(stale.promise)
      .mockRejectedValueOnce(new ManagementError("Forbidden", 403));
    const { result, rerender } = renderHook(({ path }) => useRecordingReplayState(path), {
      initialProps: { path: "/first" },
    });
    // When
    rerender({ path: "/second" });
    await waitFor(() => expect(result.current.error).toBe("Forbidden"));
    await act(async () => stale.resolve(recording()));
    // Then
    expect(result.current.recording).toBeNull();
    expect(result.current.currentCode).toBe("");
    expect(result.current.activity).toEqual([]);
  });

  it("clears private replay immediately during sign-out and ignores late loading", async () => {
    // Given
    const pending = deferred<ReplayRecording>();
    vi.mocked(getReplayRecording).mockReturnValueOnce(pending.promise);
    const { result, rerender } = renderHook(() => useRecordingReplayState("/recording"));
    // When
    session.isSigningOut = true;
    rerender();
    await act(async () => pending.resolve(recording()));
    // Then
    expect(result.current.currentCode).toBe("");
    expect(result.current.recording).toBeNull();
  });

  it("retries a network failure without exposing stale data", async () => {
    // Given
    vi.mocked(getReplayRecording)
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce(recording());
    const { result } = renderHook(() => useRecordingReplayState("/recording"));
    await waitFor(() => expect(result.current.error).toBe("Offline"));
    // When
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.loading).toBe(false));
    // Then
    expect(result.current.error).toBe("");
    expect(result.current.currentCode).toBe("private code");
  });
});
