import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { getCurrentMatch, subscribeArenaEvents } from "@/entities/match/client";

import { useArenaMatchmaking } from "@/features/arena-matchmaking/model/useArenaMatchmaking";

vi.mock("@/entities/viewer", () => ({
  useViewerSession: () => ({ viewer: { id: "player" } }),
}));
vi.mock("@/entities/match/client", () => ({
  getCurrentMatch: vi.fn(),
  subscribeArenaEvents: vi.fn(),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

it("keeps the stream and fallback polling alive across queue timer ticks", async () => {
  vi.useFakeTimers();
  const close = vi.fn();
  vi.mocked(getCurrentMatch).mockResolvedValue({ match: null });
  vi.mocked(subscribeArenaEvents).mockReturnValue(close);
  const { result, unmount } = renderHook(() => useArenaMatchmaking());
  await act(() => vi.advanceTimersByTimeAsync(0));
  vi.mocked(getCurrentMatch).mockClear();
  const stream = vi.mocked(subscribeArenaEvents).mock.calls[0][0];
  act(() => stream.onOpen?.());
  act(() =>
    stream.onEvent({
      id: "q",
      type: "matchmaking.queued",
      data: { status: "queued" },
    }),
  );
  for (let tick = 0; tick < 3; tick++) {
    await act(() => vi.advanceTimersByTimeAsync(1000));
  }
  expect(result.current.state).toBe("searching");
  expect(subscribeArenaEvents).toHaveBeenCalledTimes(1);
  expect(close).not.toHaveBeenCalled();
  expect(getCurrentMatch).toHaveBeenCalledTimes(1);
  unmount();
  expect(close).toHaveBeenCalledTimes(1);
});
