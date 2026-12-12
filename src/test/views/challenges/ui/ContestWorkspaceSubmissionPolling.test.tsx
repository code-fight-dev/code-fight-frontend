import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getChallengeByTaskId } from "@/entities/challenge/client";
import { getCurrentViewer } from "@/entities/viewer";
import { getTournamentBoard } from "@/entities/tournament";
import { ContestWorkspace } from "@/views/challenges/ui/ContestWorkspace";
import { createChallengeFixture } from "@/test/fixtures/challenge";
import { createSharedContestFixture } from "@/test/fixtures/tournament";
import { createViewerFixture } from "@/test/fixtures/viewer";
import { createSubmissionSummaryFixture } from "@/test/features/challenge-execution/model/fixtures";

const activity = vi.hoisted(() => ({ observe: vi.fn(), rejectAccess: vi.fn() }));
vi.mock("@/features/match-replay/model/capture/useReplayCapture", () => ({
  useReplayCapture: () => ({
    recorder: { current: null },
    initializing: false,
    error: null,
  }),
}));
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
// Keep the real submission API and execution hooks so polling exercises HTTP error handling.
vi.mock("@/entities/challenge/client", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@/entities/challenge/client")),
  getChallengeByTaskId: vi.fn(),
}));
vi.mock("@/views/challenges/ui/CodeEditorPanel", () => ({
  CodeEditorPanel: () => <div>Editor</div>,
}));

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.mocked(getCurrentViewer).mockResolvedValue(createViewerFixture("viewer-1"));
  vi.mocked(getTournamentBoard).mockResolvedValue(createSharedContestFixture());
  vi.mocked(getChallengeByTaskId).mockResolvedValue(
    createChallengeFixture({
      submissionHistory: [
        createSubmissionSummaryFixture({
          id: "private-history",
          tournamentId: "tournament-id",
        }),
      ],
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("contest submission verdict polling access", () => {
  it.each([401, 403])(
    "clears private history and prevents more submissions after polling returns HTTP %s",
    async (status) => {
      // Given
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(
          Response.json(
            {
              id: "pending-submission",
              task_id: "task-1",
              user_id: "viewer-1",
              tournament_id: "tournament-id",
              language: "typescript",
              language_version: "TypeScript 5.8",
              source_code: "function solve() {}",
              status: "queued",
              passed_tests: 0,
              total_tests: 5,
              score: 0,
              created_at: "2026-12-01T18:30:00Z",
              updated_at: "2026-12-01T18:30:00Z",
            },
            { status: 201 },
          ),
        )
        .mockResolvedValueOnce(
          Response.json(
            { error: "Access denied" },
            { status, headers: { "X-Request-ID": "poll-request" } },
          ),
        );
      vi.stubGlobal("fetch", fetch);

      // When
      render(<ContestWorkspace id="tournament-id" taskId="task-1" />);
      await act(async () => {});
      fireEvent.click(screen.getByRole("button", { name: "Submissions" }));

      // Then
      expect(screen.getAllByRole("article")).toHaveLength(1);
      const submit = screen.getByRole("button", { name: "Submit to contest" });
      expect(submit).toBeEnabled();

      // When
      await act(async () => fireEvent.click(submit));

      // Then
      expect(screen.getAllByRole("article")).toHaveLength(2);
      expect(fetch).toHaveBeenCalledTimes(1);

      // When
      await act(async () => vi.advanceTimersByTimeAsync(1500));

      // Then
      expect(fetch).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining("/api/submissions/pending-submission"),
        expect.objectContaining({ method: "GET", credentials: "include" }),
      );
      expect(screen.getByRole("alert")).toHaveTextContent("no longer has access");
      expect(screen.queryByRole("article")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Submit to contest" }),
      ).not.toBeInTheDocument();

      // When
      fireEvent.click(submit);
      await act(async () => vi.advanceTimersByTimeAsync(30_000));

      // Then
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(getChallengeByTaskId).toHaveBeenCalledTimes(1);
    },
  );
});
