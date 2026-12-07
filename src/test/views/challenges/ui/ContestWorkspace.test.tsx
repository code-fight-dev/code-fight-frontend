import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getChallengeByTaskId } from "@/entities/challenge/client";
import { getCurrentViewer } from "@/entities/viewer";
import { getTournamentBoard } from "@/entities/tournament";
import { ContestWorkspace } from "@/views/challenges/ui/ContestWorkspace";
import { createChallengeFixture } from "@/test/fixtures/challenge";
import { createSharedContestFixture } from "@/test/fixtures/tournament";
import { createViewerFixture } from "@/test/fixtures/viewer";
import { createSubmissionSummaryFixture } from "@/test/features/challenge-execution/model/fixtures";
import { ManagementError } from "@/shared/api/management";
import { REQUEST_TIMEOUT_MS } from "@/shared/api/requestDeadline";
import { createDeferred } from "@/test/helpers/deferred";
import type { ContestExecutionContext } from "@/features/challenge-execution";
import type { Challenge } from "@/entities/challenge";

const activity = vi.hoisted(() => ({ observe: vi.fn(), rejectAccess: vi.fn() }));
vi.mock("@/views/challenges/model/useContestActivity", () => ({
  useContestActivity: () => ({
    progress: {},
    loading: false,
    error: "",
    refresh: async () => {},
    observe: activity.observe,
    rejectAccess: activity.rejectAccess,
  }),
}));

vi.mock("@/entities/viewer", () => ({
  getCurrentViewer: vi.fn(),
  useViewerSession: () => ({
    viewer: createViewerFixture("viewer-1"),
    isLoading: false,
    isSigningOut: false,
  }),
}));
vi.mock("@/entities/tournament", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@/entities/tournament")),
  getTournamentBoard: vi.fn(),
}));
vi.mock("@/entities/challenge/client", () => ({ getChallengeByTaskId: vi.fn() }));
vi.mock("@/views/challenges/ui/ChallengeWorkspace", () => ({
  ChallengeWorkspace: ({
    challenge,
    contest,
  }: {
    challenge: Challenge;
    contest: ContestExecutionContext;
  }) => (
    <div>
      <button
        disabled={!contest.canSubmit}
        onClick={() =>
          contest.onSubmissionError(
            new ManagementError("contest submission window is closed", 409),
          )
        }
      >
        Submit test contest
      </button>
      <button
        onClick={() => contest.onSubmissionError(new ManagementError("Expired", 401))}
      >
        Expire session
      </button>
      {challenge.submissionHistory.map((item) => (
        <span key={item.id}>
          {item.id}: {item.verdict ?? "pending"} {item.errorMessage}
        </span>
      ))}
    </div>
  ),
}));
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getCurrentViewer).mockResolvedValue(createViewerFixture("viewer-1"));
  vi.mocked(getTournamentBoard).mockResolvedValue(createSharedContestFixture());
  vi.mocked(getChallengeByTaskId).mockResolvedValue(
    createChallengeFixture({ taskId: "task-1", submissionHistory: [] }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe("contest workspace access and deadline lifecycle", () => {
  it("does not fetch a guessed task before the server publishes its problem list", async () => {
    // Given
    vi.mocked(getTournamentBoard).mockResolvedValue(
      createSharedContestFixture({ problems: [] }),
    );

    // When
    render(<ContestWorkspace id="tournament-id" taskId="task-1" />);

    // Then
    await screen.findByText("This problem is not available in the contest yet.");
    expect(getChallengeByTaskId).not.toHaveBeenCalled();
  });
  it("allows only registered participants to submit", async () => {
    // Given
    vi.mocked(getTournamentBoard).mockResolvedValue(
      createSharedContestFixture({ standings: [] }),
    );

    // When
    render(<ContestWorkspace id="tournament-id" taskId="task-1" />);

    // Then
    expect(
      await screen.findByRole("button", { name: "Submit test contest" }),
    ).toBeDisabled();
    expect(
      screen.getByText("Register for this contest to submit solutions."),
    ).toBeInTheDocument();
  });
  it("allows retrying 409 after refresh with a slow browser clock and stops on server completion", async () => {
    // Given
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2000-01-01T00:00:00Z"));

    // When
    render(<ContestWorkspace id="tournament-id" taskId="task-1" />);
    await act(async () => {});

    // Then
    expect(screen.getByRole("button", { name: "Submit test contest" })).toBeEnabled();

    // When
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Submit test contest" })),
    );
    await act(async () => vi.advanceTimersByTimeAsync(5000));

    // Then
    expect(getTournamentBoard).toHaveBeenCalledTimes(3);
    expect(screen.getByRole("button", { name: "Submit test contest" })).toBeEnabled();

    // When
    const completed = createSharedContestFixture();
    completed.tournament.status = "completed";
    vi.mocked(getTournamentBoard).mockResolvedValue(completed);
    await act(async () => vi.advanceTimersByTimeAsync(5000));

    // Then
    expect(screen.getByRole("button", { name: "Submit test contest" })).toBeDisabled();
    expect(screen.getByText(/The contest results are final/)).toBeInTheDocument();
  });
  it("does not close submissions solely on crossing the browser deadline and retains pending verdicts", async () => {
    // Given
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T18:59:59Z"));
    vi.mocked(getChallengeByTaskId).mockResolvedValue(
      createChallengeFixture({
        taskId: "task-1",
        submissionHistory: [
          createSubmissionSummaryFixture({
            id: "own",
            tournamentId: "tournament-id",
            status: "running",
            verdict: undefined,
          }),
        ],
      }),
    );

    // When
    render(<ContestWorkspace id="tournament-id" taskId="task-1" />);
    await act(async () => {});

    // Then
    expect(screen.getByRole("button", { name: "Submit test contest" })).toBeEnabled();

    // When
    await act(async () => vi.advanceTimersByTimeAsync(1000));

    // Then
    expect(screen.getByRole("button", { name: "Submit test contest" })).toBeEnabled();
    expect(screen.getByText("own: pending")).toBeInTheDocument();
  });
  it("does not disable an open contest when the browser clock is years ahead", async () => {
    // Given
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2099-01-01T00:00:00Z"));

    // When
    render(<ContestWorkspace id="tournament-id" taskId="task-1" />);
    await act(async () => {});

    // Then
    expect(screen.getByRole("button", { name: "Submit test contest" })).toBeEnabled();
    expect(screen.queryByText(/Submissions are closed/)).not.toBeInTheDocument();

    // When
    await act(async () => vi.advanceTimersByTimeAsync(10_000));

    // Then
    expect(screen.getByRole("button", { name: "Submit test contest" })).toBeEnabled();
  });
  it("keeps polling a pending submission after completion until the server timeout result arrives", async () => {
    // Given
    vi.useFakeTimers();
    const board = createSharedContestFixture();
    board.tournament.status = "completed";
    vi.mocked(getTournamentBoard).mockResolvedValue(board);
    const pending = createSubmissionSummaryFixture({
      tournamentId: "tournament-id",
      status: "running",
      verdict: undefined,
    });
    vi.mocked(getChallengeByTaskId)
      .mockResolvedValueOnce(
        createChallengeFixture({ taskId: "task-1", submissionHistory: [pending] }),
      )
      .mockResolvedValue(
        createChallengeFixture({
          taskId: "task-1",
          submissionHistory: [
            {
              ...pending,
              status: "failed",
              verdict: "system_error",
              errorMessage:
                "Judge did not return a result within 30 minutes of the tournament deadline.",
            },
          ],
        }),
      );

    // When
    render(<ContestWorkspace id="tournament-id" taskId="task-1" />);
    await act(async () => {});
    await act(async () => vi.advanceTimersByTimeAsync(5000));

    // Then
    expect(screen.getByText(/system_error.*30 minutes/)).toBeInTheDocument();

    // When
    await act(async () => vi.advanceTimersByTimeAsync(5000));

    // Then
    expect(getChallengeByTaskId).toHaveBeenCalledTimes(2);
  });
  it("filters history and clears it after an access refusal", async () => {
    // Given
    vi.mocked(getChallengeByTaskId).mockResolvedValue(
      createChallengeFixture({
        taskId: "task-1",
        submissionHistory: [
          createSubmissionSummaryFixture({ id: "own", tournamentId: "tournament-id" }),
          createSubmissionSummaryFixture({ id: "practice" }),
          createSubmissionSummaryFixture({ id: "duel", matchId: "match-1" }),
          createSubmissionSummaryFixture({ id: "foreign", tournamentId: "other" }),
        ],
      }),
    );

    // When
    render(<ContestWorkspace id="tournament-id" taskId="task-1" />);

    // Then
    expect(await screen.findByText("own: accepted")).toBeInTheDocument();
    expect(screen.queryByText(/practice:|duel:|foreign:/)).not.toBeInTheDocument();

    // When
    fireEvent.click(screen.getByRole("button", { name: "Expire session" }));

    // Then
    expect(screen.getByRole("alert")).toHaveTextContent("no longer has access");
    expect(screen.queryByText("own: accepted")).not.toBeInTheDocument();
  });
  it("retries an initial problem failure without leaving the contest", async () => {
    // Given
    vi.mocked(getChallengeByTaskId)
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValue(createChallengeFixture({ taskId: "task-1" }));

    // When
    render(<ContestWorkspace id="tournament-id" taskId="task-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Retry problem" }));

    // Then
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Submit test contest" })).toBeEnabled(),
    );
  });

  it("leaves Loading after a stalled GET times out and loads the problem through Retry", async () => {
    // Given
    vi.useFakeTimers();
    const api = await vi.importActual<{
      getChallengeByTaskId: typeof getChallengeByTaskId;
    }>("@/entities/challenge/client");
    vi.mocked(getChallengeByTaskId).mockImplementation(api.getChallengeByTaskId);
    const fetchMock = vi
      .fn()
      .mockReturnValueOnce(createDeferred<Response>().promise)
      .mockResolvedValueOnce(Response.json({ task: createChallengeFixture() }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ContestWorkspace id="tournament-id" taskId="task-1" />);
    await act(async () => {});
    expect(screen.getByText(/Loading contest problem/)).toBeInTheDocument();

    // When
    await act(async () => vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS));

    // Then
    expect(screen.queryByText(/Loading contest problem/)).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("The request timed out");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // When
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Retry problem" })),
    );

    // Then
    expect(screen.getByRole("button", { name: "Submit test contest" })).toBeEnabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/api\/tasks\/id\/task-1\?tournamentId=tournament-id$/),
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it.each([401, 403])(
    "clears private data and stops polling when the task request returns %s",
    async (status) => {
      // Given
      vi.useFakeTimers();
      const own = createChallengeFixture({
        taskId: "task-1",
        submissionHistory: [
          createSubmissionSummaryFixture({
            id: "private",
            tournamentId: "tournament-id",
          }),
        ],
      });
      vi.mocked(getChallengeByTaskId)
        .mockResolvedValueOnce(own)
        .mockRejectedValue(new ManagementError("Access lost", status));

      // When
      render(<ContestWorkspace id="tournament-id" taskId="task-1" />);
      await act(async () => {});

      // Then
      expect(screen.getByText("private: accepted")).toBeInTheDocument();

      // When
      await act(async () => vi.advanceTimersByTimeAsync(5000));

      // Then
      expect(screen.getByRole("alert")).toHaveTextContent("no longer has access");
      expect(screen.queryByText("private: accepted")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Submit test contest" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Retry problem" }),
      ).not.toBeInTheDocument();

      // When
      await act(async () => vi.advanceTimersByTimeAsync(15_000));

      // Then
      expect(getChallengeByTaskId).toHaveBeenCalledTimes(2);
      expect(getCurrentViewer).toHaveBeenCalledTimes(1);
    },
  );

  it.each([null, createViewerFixture("other-viewer")])(
    "clears history when a public task endpoint would hide a changed or expired session: %j",
    async (viewer) => {
      // Given
      vi.useFakeTimers();
      vi.mocked(getCurrentViewer)
        .mockResolvedValueOnce(createViewerFixture("viewer-1"))
        .mockResolvedValue(viewer);
      vi.mocked(getChallengeByTaskId)
        .mockResolvedValueOnce(
          createChallengeFixture({
            taskId: "task-1",
            submissionHistory: [
              createSubmissionSummaryFixture({
                id: "private",
                tournamentId: "tournament-id",
              }),
            ],
          }),
        )
        .mockResolvedValue(
          createChallengeFixture({ taskId: "task-1", submissionHistory: [] }),
        );

      // When
      render(<ContestWorkspace id="tournament-id" taskId="task-1" />);
      await act(async () => {});

      // Then
      expect(screen.getByText("private: accepted")).toBeInTheDocument();

      // When
      await act(async () => vi.advanceTimersByTimeAsync(5000));

      // Then
      expect(screen.getByRole("alert")).toHaveTextContent("no longer has access");
      expect(screen.queryByText("private: accepted")).not.toBeInTheDocument();
      expect(getChallengeByTaskId).toHaveBeenCalledTimes(2);
    },
  );

  it("retains usable data after a polling network failure and recovers through retry", async () => {
    // Given
    vi.useFakeTimers();
    const own = createChallengeFixture({
      taskId: "task-1",
      submissionHistory: [
        createSubmissionSummaryFixture({ id: "private", tournamentId: "tournament-id" }),
      ],
    });
    vi.mocked(getChallengeByTaskId)
      .mockResolvedValueOnce(own)
      .mockRejectedValueOnce(new TypeError("Network unavailable"))
      .mockResolvedValue(own);

    // When
    render(<ContestWorkspace id="tournament-id" taskId="task-1" />);
    await act(async () => {});
    await act(async () => vi.advanceTimersByTimeAsync(5000));

    // Then
    expect(screen.getByRole("alert")).toHaveTextContent("Network unavailable");
    expect(screen.getByText("private: accepted")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit test contest" })).toBeEnabled();

    // When
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Retry problem" })),
    );

    // Then
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("private: accepted")).toBeInTheDocument();
    expect(getChallengeByTaskId).toHaveBeenCalledTimes(3);
  });

  it("retains data and permits retry after a network failure verifying the session", async () => {
    // Given
    vi.useFakeTimers();
    vi.mocked(getCurrentViewer)
      .mockResolvedValueOnce(createViewerFixture("viewer-1"))
      .mockRejectedValueOnce(new TypeError("Offline"))
      .mockResolvedValue(createViewerFixture("viewer-1"));

    // When
    render(<ContestWorkspace id="tournament-id" taskId="task-1" />);
    await act(async () => {});
    await act(async () => vi.advanceTimersByTimeAsync(30_000));

    // Then
    expect(screen.getByRole("alert")).toHaveTextContent("Offline");
    expect(screen.getByRole("button", { name: "Submit test contest" })).toBeEnabled();

    // When
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Retry problem" })),
    );

    // Then
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(getCurrentViewer).toHaveBeenCalledTimes(3);
  });

  it("bounds session verification while continuing frequent task polling", async () => {
    // Given
    vi.useFakeTimers();

    // When
    render(<ContestWorkspace id="tournament-id" taskId="task-1" />);
    await act(async () => {});
    await act(async () => vi.advanceTimersByTimeAsync(60_000));

    // Then
    expect(getChallengeByTaskId).toHaveBeenCalledTimes(13);
    expect(getCurrentViewer).toHaveBeenCalledTimes(3);
  });

  it("ignores an in-flight polling result after submission reports loss of access", async () => {
    // Given
    vi.useFakeTimers();
    const late = createDeferred<Challenge | null>();
    vi.mocked(getChallengeByTaskId)
      .mockResolvedValueOnce(createChallengeFixture({ taskId: "task-1" }))
      .mockReturnValueOnce(late.promise);

    // When
    render(<ContestWorkspace id="tournament-id" taskId="task-1" />);
    await act(async () => {});
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    const signal = vi.mocked(getChallengeByTaskId).mock.calls[1][1]!;
    fireEvent.click(screen.getByRole("button", { name: "Expire session" }));

    // Then
    expect(signal.aborted).toBe(true);

    // When
    await act(async () =>
      late.resolve(
        createChallengeFixture({
          taskId: "task-1",
          submissionHistory: [
            createSubmissionSummaryFixture({
              id: "late-private",
              tournamentId: "tournament-id",
            }),
          ],
        }),
      ),
    );

    // Then
    expect(screen.queryByText("late-private: accepted")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Submit test contest" }),
    ).not.toBeInTheDocument();
  });
});
