import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getTournamentBoard } from "@/entities/tournament";
import { ManagementError } from "@/shared/api/management";
import {
  useTournamentBoard,
  TOURNAMENT_POLL_INTERVAL_MS,
} from "@/features/tournament-play/model/useTournamentBoard";
import { createTournamentScenarios } from "@/test/fixtures/tournament";
import { createDeferred } from "@/test/helpers/deferred";

vi.mock("@/entities/tournament", () => ({ getTournamentBoard: vi.fn() }));
afterEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
});

describe("tournament board lifecycle", () => {
  it("preserves a rejected Join error after successful reconciliation and polling", async () => {
    // Given
    vi.useFakeTimers();
    const { upcoming, registrationClosed } = createTournamentScenarios();
    vi.mocked(getTournamentBoard)
      .mockResolvedValueOnce(upcoming)
      .mockResolvedValue(registrationClosed);
    const join = vi
      .fn()
      .mockRejectedValue(new ManagementError("Registration is closed", 409));
    const { result } = renderHook(() => useTournamentBoard("tournament-id"));
    await act(async () => {});

    // When
    await act(async () => result.current.act(join));

    // Then
    expect(result.current.board).toEqual(registrationClosed);
    expect(result.current.error).toBe("Registration is closed");
    expect(result.current.busy).toBe(false);
    expect(getTournamentBoard).toHaveBeenCalledTimes(2);

    // When
    await act(async () => vi.advanceTimersByTimeAsync(TOURNAMENT_POLL_INTERVAL_MS));

    // Then
    expect(result.current.error).toBe("Registration is closed");
    expect(getTournamentBoard).toHaveBeenCalledTimes(3);
    expect(join).toHaveBeenCalledOnce();
  });

  it("polls server transitions and stops once the tournament completes", async () => {
    vi.useFakeTimers();
    const { upcoming, completed } = createTournamentScenarios();
    vi.mocked(getTournamentBoard)
      .mockResolvedValueOnce(upcoming)
      .mockResolvedValue(completed);
    const { result } = renderHook(() => useTournamentBoard("tournament-id"));
    await act(async () => {});
    expect(result.current.board?.tournament.status).toBe("published");
    await act(async () => vi.advanceTimersByTimeAsync(TOURNAMENT_POLL_INTERVAL_MS));
    expect(result.current.board?.tournament.status).toBe("completed");
    await act(async () => vi.advanceTimersByTimeAsync(TOURNAMENT_POLL_INTERVAL_MS * 3));
    expect(getTournamentBoard).toHaveBeenCalledTimes(2);
  });

  it("prevents duplicate mutations and reconciles without retrying the POST", async () => {
    vi.mocked(getTournamentBoard).mockResolvedValue(createTournamentScenarios().upcoming);
    const pending = createDeferred<void>();
    const action = vi.fn().mockReturnValue(pending.promise);
    const { result } = renderHook(() => useTournamentBoard("tournament-id"));
    await waitFor(() => expect(result.current.board).not.toBeNull());
    let first: Promise<void>;
    act(() => {
      first = result.current.act(action);
      void result.current.act(action);
    });
    expect(action).toHaveBeenCalledTimes(1);
    await act(async () => {
      pending.resolve();
      await first;
    });
    expect(getTournamentBoard).toHaveBeenCalledTimes(2);
    expect(result.current.busy).toBe(false);
  });

  it("aborts pending reads on unmount", () => {
    vi.mocked(getTournamentBoard).mockReturnValue(new Promise(() => {}));
    const { unmount } = renderHook(() => useTournamentBoard("tournament-id"));
    const signal = vi.mocked(getTournamentBoard).mock.calls[0][1];
    unmount();
    expect(signal?.aborted).toBe(true);
  });
});
