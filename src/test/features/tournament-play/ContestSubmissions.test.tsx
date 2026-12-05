import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getChallengeByTaskId } from "@/entities/challenge/client";
import type { Challenge } from "@/entities/challenge";
import { ContestSubmissions } from "@/features/tournament-play/ui/ContestSubmissions";
import { createSharedContestFixture } from "@/test/fixtures/tournament";
import { createChallengeFixture } from "@/test/fixtures/challenge";
import { createSubmissionSummaryFixture } from "@/test/features/challenge-execution/model/fixtures";
import { createDeferred } from "@/test/helpers/deferred";
import { ManagementError } from "@/shared/api/management";

const solutions = vi.hoisted(() => ({ render: vi.fn() }));
vi.mock("@/entities/challenge/client", () => ({ getChallengeByTaskId: vi.fn() }));
vi.mock("@/features/tournament-play/ui/ContestSolutionViewer", () => ({
  ContestSolutionViewer: (props: { onAccessError: (error: unknown) => void }) => {
    solutions.render(props);
    return null;
  },
}));
const problems = createSharedContestFixture().problems!;
function submission(id: string) {
  return createSubmissionSummaryFixture({
    id,
    tournamentId: "cup",
    createdAt: "2026-12-05T17:01:00Z",
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getChallengeByTaskId).mockImplementation(async (taskId) =>
    createChallengeFixture({ taskId, submissionHistory: [submission(taskId)] }),
  );
});

describe("own contest submission list", () => {
  it("loads at most four problems at once", async () => {
    // Given
    const many = Array.from({ length: 9 }, (_, i) => ({
      ...problems[0],
      taskId: `task-${i}`,
      position: i + 1,
    }));
    const pending = many.map(() => createDeferred<Challenge | null>());
    vi.mocked(getChallengeByTaskId).mockImplementation(
      (id) => pending[many.findIndex((problem) => problem.taskId === id)].promise,
    );

    // When
    render(<ContestSubmissions tournamentId="cup" problems={many} />);
    fireEvent.click(screen.getByRole("button", { name: "Load my submissions" }));

    // Then
    expect(getChallengeByTaskId).toHaveBeenCalledTimes(4);

    // When
    await act(async () =>
      pending
        .slice(0, 4)
        .forEach((item, index) =>
          item.resolve(
            createChallengeFixture({ submissionHistory: [submission(`first-${index}`)] }),
          ),
        ),
    );

    // Then
    await waitFor(() => expect(getChallengeByTaskId).toHaveBeenCalledTimes(8));

    // When
    await act(async () =>
      pending.slice(4, 8).forEach((item, index) =>
        item.resolve(
          createChallengeFixture({
            submissionHistory: [submission(`second-${index}`)],
          }),
        ),
      ),
    );

    // Then
    await waitFor(() => expect(getChallengeByTaskId).toHaveBeenCalledTimes(9));

    // When
    await act(async () =>
      pending[8].resolve(
        createChallengeFixture({ submissionHistory: [submission("last")] }),
      ),
    );

    // Then
    expect(await screen.findAllByRole("listitem")).toHaveLength(9);
  });

  it("shows loaded entries in portions without claiming server pagination or including other scopes", async () => {
    // Given
    vi.mocked(getChallengeByTaskId).mockResolvedValue(
      createChallengeFixture({
        submissionHistory: [
          ...Array.from({ length: 45 }, (_, i) => submission(`own-${i}`)),
          { ...submission("practice"), tournamentId: undefined },
          { ...submission("duel"), matchId: "match" },
          { ...submission("other"), tournamentId: "other-cup" },
        ],
      }),
    );

    // When
    render(<ContestSubmissions tournamentId="cup" problems={problems.slice(0, 1)} />);
    fireEvent.click(screen.getByRole("button", { name: "Load my submissions" }));

    // Then
    expect(await screen.findAllByRole("listitem")).toHaveLength(20);
    expect(screen.getByText(/Showing 20 of 45 loaded submissions/)).toBeInTheDocument();
    expect(screen.getByText(/older contest attempts may be absent/)).toBeInTheDocument();

    // When
    fireEvent.click(screen.getByRole("button", { name: "Show more loaded submissions" }));

    // Then
    expect(screen.getAllByRole("listitem")).toHaveLength(40);

    // When
    fireEvent.click(screen.getByRole("button", { name: "Show more loaded submissions" }));

    // Then
    expect(screen.getAllByRole("listitem")).toHaveLength(45);
    expect(
      screen.queryByRole("button", { name: "Show more loaded submissions" }),
    ).not.toBeInTheDocument();
    expect(getChallengeByTaskId).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403])(
    "clears private rows after HTTP %s and ignores late success",
    async (status) => {
      // Given
      render(<ContestSubmissions tournamentId="cup" problems={problems} />);
      fireEvent.click(screen.getByRole("button", { name: "Load my submissions" }));

      expect(await screen.findAllByRole("listitem")).toHaveLength(2);
      const first = createDeferred<Challenge | null>();
      const late = createDeferred<Challenge | null>();

      // When
      vi.mocked(getChallengeByTaskId)
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(late.promise);
      fireEvent.click(screen.getByRole("button", { name: "Refresh submissions" }));
      const signal = vi.mocked(getChallengeByTaskId).mock.calls.at(-1)![1]!;
      await act(async () => {
        first.reject(new ManagementError("Access lost", status));
      });

      // Then
      expect(signal.aborted).toBe(true);
      expect(screen.queryAllByRole("listitem")).toHaveLength(0);

      // When
      await act(async () =>
        late.resolve(
          createChallengeFixture({ submissionHistory: [submission("late-private")] }),
        ),
      );

      // Then
      expect(screen.queryAllByRole("listitem")).toHaveLength(0);
      expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Refresh submissions" }),
      ).not.toBeInTheDocument();
    },
  );

  it("cancels a refresh and removes cached rows when the source viewer loses access", async () => {
    // Given
    render(<ContestSubmissions tournamentId="cup" problems={problems.slice(0, 1)} />);
    fireEvent.click(screen.getByRole("button", { name: "Load my submissions" }));

    await screen.findByRole("listitem");
    const late = createDeferred<Challenge | null>();

    // When
    vi.mocked(getChallengeByTaskId).mockReturnValue(late.promise);
    fireEvent.click(screen.getByRole("button", { name: "Refresh submissions" }));
    act(() =>
      solutions.render.mock.calls[0][0].onAccessError(
        new ManagementError("Expired", 401),
      ),
    );
    await act(async () =>
      late.resolve(
        createChallengeFixture({ submissionHistory: [submission("private")] }),
      ),
    );

    // Then
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    expect(
      screen.queryByRole("button", { name: "Retry submissions" }),
    ).not.toBeInTheDocument();
  });

  it("keeps rows on network failure, retries, and recognizes a later parallel access denial", async () => {
    // Given
    render(<ContestSubmissions tournamentId="cup" problems={problems} />);
    fireEvent.click(screen.getByRole("button", { name: "Load my submissions" }));

    expect(await screen.findAllByRole("listitem")).toHaveLength(2);

    // When
    vi.mocked(getChallengeByTaskId).mockRejectedValueOnce(new Error("Offline"));
    fireEvent.click(screen.getByRole("button", { name: "Refresh submissions" }));

    // Then
    await screen.findByRole("button", { name: "Retry submissions" });
    for (const call of vi.mocked(getChallengeByTaskId).mock.calls.slice(-2))
      expect(call[1]!.aborted).toBe(true);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);

    // When
    fireEvent.click(screen.getByRole("button", { name: "Retry submissions" }));

    // Then
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    const offline = createDeferred<Challenge | null>();
    const denied = createDeferred<Challenge | null>();

    // When
    vi.mocked(getChallengeByTaskId)
      .mockReturnValueOnce(offline.promise)
      .mockReturnValueOnce(denied.promise);
    fireEvent.click(screen.getByRole("button", { name: "Refresh submissions" }));
    await act(async () => offline.reject(new Error("Offline")));

    // Then
    expect(screen.getAllByRole("listitem")).toHaveLength(2);

    // When
    await act(async () => denied.reject(new ManagementError("Forbidden", 403)));

    // Then
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
  });
});
