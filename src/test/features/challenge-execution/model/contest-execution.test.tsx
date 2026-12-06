import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createContestSubmission,
  createTaskSubmission,
  getSubmission,
  createTaskRun,
} from "@/entities/challenge/client";
import { useChallengeExecution } from "@/features/challenge-execution";
import { ManagementError } from "@/shared/api/management";
import {
  createExecutionHarnessProps,
  createTaskSubmissionFixture,
  createSubmissionSummaryFixture,
} from "./fixtures";

vi.mock("@/entities/challenge/client", () => ({
  createContestSubmission: vi.fn(),
  createTaskSubmission: vi.fn(),
  getSubmission: vi.fn(),
  createTaskRun: vi.fn(),
  getCodeRun: vi.fn(),
}));
beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.useRealTimers());
function params() {
  return {
    ...createExecutionHarnessProps(),
    contest: {
      tournamentId: "contest-1",
      canSubmit: true,
      onSubmissionError: vi.fn(),
      onSubmissionSettled: vi.fn(),
    },
  };
}
describe("contest execution through the existing workspace", () => {
  it.each(["run", "submit"] as const)(
    "sends replay correlation in the initial %s request before a response or navigation",
    async (action) => {
      // Given
      const input = params();
      const correlation = {
        action_id: "action",
        t_ms: 135000,
        tournament_id: input.contest.tournamentId,
      };
      const replayAction = { correlation, created: vi.fn(), settled: vi.fn() };
      const replay = { beginAction: vi.fn().mockReturnValue(replayAction) };
      const endpoint = action === "run" ? createTaskRun : createContestSubmission;
      vi.mocked(endpoint).mockReturnValue(new Promise<never>(() => {}));
      const { result, unmount } = renderHook(() =>
        useChallengeExecution({ ...input, replay }),
      );
      // When
      act(() => result.current.handleAction(action));
      unmount();
      // Then
      const args = vi.mocked(endpoint).mock.calls[0];
      expect(args).toContainEqual(expect.objectContaining({ replay: correlation }));
      expect((args.at(-1) as AbortSignal).aborted).toBe(true);
      expect(replayAction.created).not.toHaveBeenCalled();
    },
  );

  it("permits a subsequent successful submission after a temporary 409", async () => {
    const input = params();
    vi.mocked(createContestSubmission)
      .mockRejectedValueOnce(
        new ManagementError("contest submission window is closed", 409),
      )
      .mockResolvedValueOnce(
        createTaskSubmissionFixture({
          tournamentId: "contest-1",
          status: "finished",
          verdict: "accepted",
        }),
      );
    const { result } = renderHook(() => useChallengeExecution(input));
    act(() => result.current.handleAction("submit"));
    await waitFor(() => expect(result.current.executionStatus).toBe("error"));
    act(() => result.current.handleAction("submit"));
    await waitFor(() => expect(result.current.executionStatus).toBe("submitted"));
    expect(createContestSubmission).toHaveBeenCalledTimes(2);
    expect(result.current.submissions[0].verdict).toBe("accepted");
  });
  it.each(["accepted", "wrong_answer", "compile_error", "system_error"] as const)(
    "uses the dedicated endpoint and preserves verdict %s",
    async (verdict) => {
      const input = params();
      vi.mocked(createContestSubmission).mockResolvedValue(
        createTaskSubmissionFixture({
          tournamentId: "contest-1",
          status: verdict === "system_error" ? "failed" : "finished",
          verdict,
          errorMessage:
            verdict === "system_error"
              ? "Judge did not return a result within 30 minutes of the tournament deadline."
              : undefined,
        }),
      );
      const { result } = renderHook(() => useChallengeExecution(input));
      act(() => result.current.handleAction("submit"));
      await waitFor(() => expect(result.current.executionStatus).toBe("submitted"));
      expect(createContestSubmission).toHaveBeenCalledWith(
        "contest-1",
        "task-1",
        {
          language: "typescript",
          languageVersion: "TypeScript 5.8",
          sourceCode: input.sourceCode,
        },
        expect.any(AbortSignal),
      );
      expect(createTaskSubmission).not.toHaveBeenCalled();
      expect(result.current.submissions[0]).toMatchObject({
        tournamentId: "contest-1",
        verdict,
      });
      expect(input.contest.onSubmissionSettled).toHaveBeenCalled();
      if (verdict === "system_error")
        expect(result.current.outputMessage).toContain("30 minutes");
    },
  );
  it("filters practice, duel and other contest submissions from contest history", () => {
    const input = params();
    input.challenge.submissionHistory = [
      createSubmissionSummaryFixture({ id: "practice" }),
      createSubmissionSummaryFixture({ id: "duel", matchId: "match-1" }),
      createSubmissionSummaryFixture({ id: "other", tournamentId: "other-contest" }),
      createSubmissionSummaryFixture({ id: "own", tournamentId: "contest-1" }),
    ];
    const { result } = renderHook(() => useChallengeExecution(input));
    expect(result.current.submissions.map((item) => item.id)).toEqual(["own"]);
  });
  it("filters duel and contest history from the practice workspace", () => {
    const input = params();
    input.challenge.submissionHistory = [
      createSubmissionSummaryFixture({ id: "practice" }),
      createSubmissionSummaryFixture({ id: "duel", matchId: "match-1" }),
      createSubmissionSummaryFixture({ id: "contest", tournamentId: "contest-1" }),
    ];
    const { result } = renderHook(() =>
      useChallengeExecution({ ...input, contest: undefined }),
    );
    expect(result.current.submissions.map((item) => item.id)).toEqual(["practice"]);
  });
  it("keeps an admitted attempt pending until the Judge verdict arrives", async () => {
    vi.useFakeTimers();
    vi.mocked(createContestSubmission).mockResolvedValue(
      createTaskSubmissionFixture({
        tournamentId: "contest-1",
        status: "queued",
        verdict: undefined,
      }),
    );
    vi.mocked(getSubmission).mockResolvedValue(
      createTaskSubmissionFixture({
        tournamentId: "contest-1",
        status: "finished",
        verdict: "accepted",
      }),
    );
    const input = params();
    const { result, rerender } = renderHook(
      ({ canSubmit }) =>
        useChallengeExecution({ ...input, contest: { ...input.contest, canSubmit } }),
      { initialProps: { canSubmit: true } },
    );
    await act(async () => result.current.handleAction("submit"));
    expect(result.current.submissions[0].status).toBe("queued");
    rerender({ canSubmit: false });
    await act(async () => vi.advanceTimersByTimeAsync(1500));
    expect(result.current.submissions[0].verdict).toBe("accepted");
    expect(result.current.executionStatus).toBe("submitted");
  });
  it("does not submit when the contest window is closed", () => {
    const input = params();
    input.contest.canSubmit = false;
    const { result } = renderHook(() => useChallengeExecution(input));
    act(() => result.current.handleAction("submit"));
    expect(createContestSubmission).not.toHaveBeenCalled();
    expect(createTaskSubmission).not.toHaveBeenCalled();
  });
  it("reports a server deadline refusal without fabricating a submission", async () => {
    const input = params();
    const error = new ManagementError("Contest submission window is closed", 409);
    vi.mocked(createContestSubmission).mockRejectedValue(error);
    const { result } = renderHook(() => useChallengeExecution(input));
    act(() => result.current.handleAction("submit"));
    await waitFor(() =>
      expect(input.contest.onSubmissionError).toHaveBeenCalledWith(error),
    );
    expect(result.current.submissions).toEqual([]);
    expect(result.current.outputMessage).toContain("closed");
  });
  it("does not downgrade a final verdict when a stale history refresh arrives", async () => {
    const input = params();
    input.challenge.submissionHistory = [];
    vi.mocked(createContestSubmission).mockResolvedValue(
      createTaskSubmissionFixture({
        tournamentId: "contest-1",
        status: "finished",
        verdict: "accepted",
      }),
    );
    const { result, rerender } = renderHook(
      ({ challenge }) => useChallengeExecution({ ...input, challenge }),
      { initialProps: { challenge: input.challenge } },
    );
    act(() => result.current.handleAction("submit"));
    await waitFor(() => expect(result.current.executionStatus).toBe("submitted"));
    rerender({
      challenge: {
        ...input.challenge,
        submissionHistory: [
          createSubmissionSummaryFixture({
            tournamentId: "contest-1",
            status: "queued",
            verdict: undefined,
          }),
        ],
      },
    });
    expect(result.current.submissions[0].verdict).toBe("accepted");
  });
});
