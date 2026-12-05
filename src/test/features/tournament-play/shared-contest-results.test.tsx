import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTournamentBoard, getTournamentHistory } from "@/entities/tournament";
import { TournamentBoardView } from "@/features/tournament-play/TournamentBoardView";
import { TournamentHistory } from "@/features/tournament-play/TournamentHistory";
import {
  createSharedContestFixture,
  createTournamentParticipationFixture,
} from "@/test/fixtures/tournament";
import { createViewerFixture } from "@/test/fixtures/viewer";

vi.mock("@/entities/viewer", () => ({
  useViewerSession: () => ({ viewer: createViewerFixture("viewer-1"), isLoading: false }),
}));
vi.mock("@/entities/tournament", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@/entities/tournament")),
  getTournamentBoard: vi.fn(),
  getTournamentHistory: vi.fn(),
}));
beforeEach(() => vi.resetAllMocks());
describe("shared contest results and participation history", () => {
  it("shows the Backend problem order and score without round-robin fixtures or actions", async () => {
    // Given
    vi.mocked(getTournamentBoard).mockResolvedValue(createSharedContestFixture());

    // When
    render(<TournamentBoardView id="tournament-id" />);

    // Then
    expect(await screen.findByRole("link", { name: /1\. Mirror Log/ })).toHaveAttribute(
      "href",
      "/tournaments/tournament-id/problems/task-1",
    );
    expect(screen.getByRole("columnheader", { name: "Solved" })).toBeInTheDocument();
    const row = screen.getAllByRole("row")[1];
    expect(within(row).getByText("#3")).toBeInTheDocument();
    expect(within(row).getByText("20m 47s")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Rounds" })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Wins" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Finalize tournament" }),
    ).not.toBeInTheDocument();
  });
  it("does not reveal guessed tasks before Backend exposes the problem list", async () => {
    // Given
    const board = createSharedContestFixture({ problems: [], standings: [] });
    board.tournament.status = "published";
    vi.mocked(getTournamentBoard).mockResolvedValue(board);

    // When
    render(<TournamentBoardView id="tournament-id" />);

    // Then
    expect(
      await screen.findByText("Problems will appear after the scheduled start."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Join tournament" })).toBeEnabled();
    expect(screen.queryByRole("link", { name: /Mirror Log/ })).not.toBeInTheDocument();
  });
  it("shows final rank, solved, penalty and rating from history rather than duel stats", async () => {
    // Given
    vi.mocked(getTournamentHistory).mockResolvedValue({
      items: [
        createTournamentParticipationFixture({
          format: "shared_problem_set",
          rank: 7,
          solved: 2,
          penaltySeconds: 1337,
          contestRatingBefore: 1700,
          contestRatingAfter: 1713,
        }),
      ],
    });

    // When
    render(<TournamentHistory />);

    // Then
    expect(await screen.findByText("#7")).toBeInTheDocument();
    expect(screen.getByText("22m 17s")).toBeInTheDocument();
    expect(screen.getByText("(+13)")).toBeInTheDocument();
    expect(screen.getByText("1,700 → 1,713")).toBeInTheDocument();
    expect(screen.queryByText("Played")).not.toBeInTheDocument();
    expect(screen.queryByText("Wins")).not.toBeInTheDocument();
  });
  it("does not silently render an unknown format as round-robin", async () => {
    // Given
    const board = createSharedContestFixture();
    board.tournament.format = "future_format";
    vi.mocked(getTournamentBoard).mockResolvedValue(board);

    // When
    render(<TournamentBoardView id="tournament-id" />);

    // Then
    expect(
      await screen.findByText("This tournament format is not supported yet."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Join tournament" }),
    ).not.toBeInTheDocument();
  });
});
