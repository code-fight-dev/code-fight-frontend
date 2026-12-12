import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ContestSolutionViewer } from "@/features/tournament-play/ui/ContestSolutionViewer";
import { getOwnContestSolution } from "@/entities/challenge/client";
import { ManagementError } from "@/shared/api/management";
import { createTaskSubmissionFixture } from "@/test/features/challenge-execution/model/fixtures";
import { createDeferred } from "@/test/helpers/deferred";
import type { TaskSubmission } from "@/entities/challenge";

const session = vi.hoisted(() => ({
  viewer: { id: "alice" } as { id: string } | null,
  isSigningOut: false,
}));
vi.mock("@/entities/viewer", () => ({ useViewerSession: () => session }));
vi.mock("@/entities/challenge/client", () => ({ getOwnContestSolution: vi.fn() }));
const props = { tournamentId: "cup", taskId: "task-1", submissionId: "submission" };
const solution = createTaskSubmissionFixture({
  sourceCode: '<script>alert("source")</script>',
  runTimeMs: 16,
  peakMemoryKb: 18432,
});
beforeEach(() => {
  vi.resetAllMocks();
  session.viewer = { id: "alice" };
  session.isSigningOut = false;
  vi.mocked(getOwnContestSolution).mockResolvedValue(solution);
});

describe("read-only owned solution", () => {
  it("loads on demand, scopes by account and displays escaped code and server metrics", async () => {
    // Given
    render(<ContestSolutionViewer {...props} />);

    expect(getOwnContestSolution).not.toHaveBeenCalled();

    // When
    fireEvent.click(screen.getByRole("button", { name: "View solution" }));

    // Then
    const source = await screen.findByRole("region", {
      name: "Read-only solution source",
    });
    expect(source).toHaveTextContent(solution.sourceCode);
    expect(source.querySelector("script")).toBeNull();
    expect(screen.getByText("Runtime: 16 ms")).toBeInTheDocument();
    expect(screen.getByText(/^Memory:/)).toHaveTextContent(/Memory:\s*18[\s,]432 KB/);
    expect(getOwnContestSolution).toHaveBeenCalledWith(
      "cup",
      "task-1",
      "submission",
      "alice",
      expect.any(AbortSignal),
    );
  });
  it("retains usable code after a network error and retries", async () => {
    // Given
    render(<ContestSolutionViewer {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "View solution" }));

    await screen.findByText("Read-only · Your submitted source");

    // When
    vi.mocked(getOwnContestSolution).mockRejectedValueOnce(new Error("Offline"));
    fireEvent.click(screen.getByRole("button", { name: "Refresh solution" }));

    // Then
    expect(await screen.findByRole("alert")).toHaveTextContent("Offline");
    expect(screen.getByLabelText("Read-only solution source")).toHaveTextContent(
      solution.sourceCode,
    );

    // When
    fireEvent.click(screen.getByRole("button", { name: "Retry solution" }));

    // Then
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });
  it.each([401, 403])(
    "removes previously loaded private source after HTTP %s",
    async (status) => {
      // Given
      const onAccessError = vi.fn();

      // When
      render(<ContestSolutionViewer {...props} onAccessError={onAccessError} />);
      fireEvent.click(screen.getByRole("button", { name: "View solution" }));

      // Then
      await screen.findByText("Read-only · Your submitted source");
      const denied = new ManagementError("Denied", status);

      // When
      vi.mocked(getOwnContestSolution).mockRejectedValue(denied);
      fireEvent.click(screen.getByRole("button", { name: "Refresh solution" }));

      // Then
      await screen.findByRole("alert");
      expect(
        screen.queryByLabelText("Read-only solution source"),
      ).not.toBeInTheDocument();
      expect(onAccessError).toHaveBeenCalledWith(denied);
    },
  );
  it("aborts an in-flight private read and resets the panel when the account changes", async () => {
    // Given
    const late = createDeferred<TaskSubmission>();
    vi.mocked(getOwnContestSolution).mockReturnValue(late.promise);

    // When
    const { rerender } = render(<ContestSolutionViewer {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "View solution" }));
    const signal = vi.mocked(getOwnContestSolution).mock.calls[0][4]!;
    session.viewer = { id: "bob" };
    rerender(<ContestSolutionViewer {...props} />);

    // Then
    expect(signal.aborted).toBe(true);

    // When
    await act(async () => late.resolve(solution));

    // Then
    expect(screen.queryByLabelText("Read-only solution source")).not.toBeInTheDocument();

    // When
    session.isSigningOut = true;
    rerender(<ContestSolutionViewer {...props} />);

    // Then
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
