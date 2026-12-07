import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getTournamentBoard,
  getTournamentHistory,
  joinTournament,
  scheduleTournamentMatch,
} from "@/entities/tournament";
import { startMatch } from "@/entities/match/client";
import { TournamentBoardView } from "@/features/tournament-play/TournamentBoardView";
import { TournamentHistory } from "@/features/tournament-play/TournamentHistory";
import {
  createSingleEliminationFixture,
  createTournamentParticipationFixture,
} from "@/test/fixtures/tournament";
import { ManagementError } from "@/shared/api/management";

const session = vi.hoisted(() => ({
  viewer: { id: "visitor", username: "visitor", role: "user" },
}));
vi.mock("@/entities/viewer", () => ({
  useViewerSession: () => ({ viewer: session.viewer, isLoading: false }),
}));
vi.mock("@/entities/tournament", async (original) => ({
  ...(await original<object>()),
  getTournamentBoard: vi.fn(),
  getTournamentHistory: vi.fn(),
  joinTournament: vi.fn(),
  scheduleTournamentMatch: vi.fn(),
}));
vi.mock("@/entities/match/client", () => ({ startMatch: vi.fn() }));
beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(session.viewer, { id: "visitor", username: "visitor", role: "user" });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
function show(board = createSingleEliminationFixture()) {
  vi.mocked(getTournamentBoard).mockResolvedValue(board);
  return render(<TournamentBoardView id="tournament-id" />);
}
function activeBoard(status = "pending") {
  const board = createSingleEliminationFixture(2);
  board.bracket!.slots[0].status = status;
  board.bracket!.slots[0].matchId = "match-live";
  board.fixtures[0] = {
    ...board.fixtures[0],
    status,
    matchId: "match-live",
    readyDeadlineAt: "2026-12-03T18:05:00Z",
  };
  return board;
}
describe("single-elimination board", () => {
  it.each([
    [2, 1, 0],
    [3, 3, 1],
    [5, 7, 3],
    [8, 7, 0],
    [16, 15, 0],
  ])(
    "renders the persisted slots and byes for %s participants",
    async (players, slots, byes) => {
      // When
      show(createSingleEliminationFixture(players));

      // Then
      await screen.findByRole("region", { name: "Tournament bracket" });
      expect(screen.getAllByRole("article")).toHaveLength(slots);
      expect(screen.queryAllByText("BYE · Automatic advance")).toHaveLength(byes);
      expect(screen.getByText(/up to 30 minutes/)).toBeInTheDocument();
    },
  );
  it("keeps registration and an empty bracket before the server draw", async () => {
    // Given
    const board = createSingleEliminationFixture(0);
    board.tournament.status = "published";

    // When
    show(board);

    // Then
    expect(
      await screen.findByText("The bracket will appear after the scheduled start."),
    ).toBeInTheDocument();

    // When
    fireEvent.click(screen.getByRole("button", { name: "Join tournament" }));

    // Then
    await waitFor(() =>
      expect(joinTournament).toHaveBeenCalledWith(
        "tournament-id",
        expect.any(AbortSignal),
      ),
    );
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    expect(screen.queryByText("Close registration and start")).not.toBeInTheDocument();
  });
  it("renders automatic advancement and unresolved sides exactly as supplied", async () => {
    // When
    show();

    // Then
    const final = await screen.findByRole("article", { name: "Round 2, match 1" });
    expect(within(final).getByText("player1")).toBeInTheDocument();
    expect(
      within(final).getByRole("link", { name: "Winner of Semifinals, match 2" }),
    ).toHaveAttribute("href", "#bracket-slot-slot-1-2");
    expect(within(final).queryByText("player2")).not.toBeInTheDocument();
    expect(within(final).queryByRole("button")).not.toBeInTheDocument();
  });
  it("uses nextSlotSide instead of inferring destinations from array order", async () => {
    // Given
    const board = createSingleEliminationFixture(8);
    [board.bracket!.slots[0].nextSlotSide, board.bracket!.slots[1].nextSlotSide] = [2, 1];
    board.bracket!.slots.reverse();

    // When
    show(board);

    // Then
    const first = await screen.findByRole("article", { name: "Round 1, match 1" });
    expect(
      within(first).getByRole("link", { name: "Winner → Semifinals, match 1, side 2" }),
    ).toHaveAttribute("href", "#bracket-slot-slot-2-1");
    const next = screen.getByRole("article", { name: "Round 2, match 1" });
    expect(within(next).getAllByRole("link")[0]).toHaveTextContent(
      "Winner of Quarterfinals, match 2",
    );
    expect(screen.getAllByRole("article")[0]).toHaveAccessibleName("Round 1, match 1");
  });
  it.each([
    ["waiting", "Waiting for earlier rounds"],
    ["bye", "BYE · Automatic advance"],
    ["ready", "Ready to activate"],
    ["replay_required", "Replay required"],
    ["pending", "Ready check"],
    ["running", "In progress"],
    ["finished", "Finished"],
    ["closed", "Closed without a winner"],
    ["paused", "paused"],
  ])(
    "renders server status %s without scheduling for a spectator",
    async (status, label) => {
      // Given
      const board = activeBoard(status);

      // When
      show(board);

      // Then
      const card = await screen.findByRole("article");
      expect(within(card).getByText(label)).toBeInTheDocument();
      expect(within(card).queryByRole("button")).not.toBeInTheDocument();
      expect(within(card).queryByText("Open match")).not.toBeInTheDocument();
    },
  );
  it("lets the owner activate a ready fixture through the existing endpoint", async () => {
    // Given
    Object.assign(session.viewer, { id: "owner-id", role: "organizer" });
    const board = createSingleEliminationFixture(2);

    // When
    show(board);
    fireEvent.click(await screen.findByRole("button", { name: "Activate match" }));

    // Then
    await waitFor(() =>
      expect(scheduleTournamentMatch).toHaveBeenCalledWith(
        "tournament-id",
        board.fixtures[0].id,
      ),
    );
    expect(getTournamentBoard).toHaveBeenCalledTimes(2);
  });
  it.each([
    ["ready", "Activate match"],
    ["replay_required", "Schedule replay"],
  ])(
    "hides %s scheduling after a board poll closes the server window",
    async (slotStatus, label) => {
      // Given
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2000-01-01T00:00:00Z"));
      Object.assign(session.viewer, { id: "owner-id", role: "organizer" });
      const board = createSingleEliminationFixture(2);
      board.bracket!.slots[0].status = slotStatus;
      if (slotStatus === "replay_required") {
        board.bracket!.slots[0].matchId = "previous-match";
        board.fixtures[0].matchId = "previous-match";
        board.fixtures[0].status = "cancelled";
      }
      show(board);
      await act(async () => {});
      expect(screen.getByRole("button", { name: label })).toBeEnabled();
      const settled = {
        ...board,
        bracket: { ...board.bracket!, schedulingOpen: false },
      };

      // When
      vi.mocked(getTournamentBoard).mockResolvedValue(settled);
      await act(async () => vi.advanceTimersByTimeAsync(5000));

      // Then
      expect(screen.queryByRole("button", { name: label })).not.toBeInTheDocument();
      expect(
        screen.getByRole("region", { name: "Tournament bracket" }),
      ).toBeInTheDocument();
      expect(settled.tournament.status).toBe("running");
      expect(settled.bracket.slots[0].status).toBe(slotStatus);
      expect(scheduleTournamentMatch).not.toHaveBeenCalled();

      // When
      await act(async () => vi.advanceTimersByTimeAsync(5000));

      // Then
      expect(getTournamentBoard).toHaveBeenCalledTimes(3);
    },
  );

  it.each(["ready", "replay_required"])(
    "keeps a legacy bracket with a %s slot viewable without schedulingOpen",
    async (slotStatus) => {
      // Given
      Object.assign(session.viewer, { id: "owner-id", role: "organizer" });
      const board = createSingleEliminationFixture(2);
      delete board.bracket!.schedulingOpen;
      board.bracket!.slots[0].status = slotStatus;

      // When
      show(board);

      // Then
      expect(
        await screen.findByRole("region", { name: "Tournament bracket" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Activate match" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Schedule replay" }),
      ).not.toBeInTheDocument();
    },
  );

  it.each(["pending", "running"])(
    "keeps %s match entry available after scheduling closes",
    async (status) => {
      // Given
      session.viewer.id = "player-1";
      const board = activeBoard(status);
      board.bracket!.schedulingOpen = false;

      // When
      show(board);

      // Then
      expect(await screen.findByRole("link", { name: "Open match" })).toHaveAttribute(
        "href",
        "/arena/match/match-live",
      );
      if (status === "pending")
        expect(screen.getByRole("button", { name: "Confirm readiness" })).toBeEnabled();
    },
  );
  it.each(["finished", "cancelled"])(
    "schedules a replay after a %s match and permits retry after 409",
    async (status) => {
      // Given
      Object.assign(session.viewer, { id: "owner-id", role: "organizer" });
      const board = activeBoard(status);
      board.bracket!.slots[0].status = "replay_required";

      // When
      show(board);
      vi.mocked(scheduleTournamentMatch).mockRejectedValueOnce(
        new ManagementError("Player is still in another match", 409),
      );
      fireEvent.click(await screen.findByRole("button", { name: "Schedule replay" }));

      // Then
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Player is still in another match",
      );
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Schedule replay" })).toBeEnabled(),
      );

      // When
      fireEvent.click(screen.getByRole("button", { name: "Schedule replay" }));

      // Then
      await waitFor(() => expect(scheduleTournamentMatch).toHaveBeenCalledTimes(2));
      expect(scheduleTournamentMatch).toHaveBeenLastCalledWith(
        "tournament-id",
        board.fixtures[0].id,
      );
    },
  );
  it("reuses readiness and arena entry for the participant identified by the server", async () => {
    // Given
    session.viewer.id = "player-1";

    // When
    show(activeBoard());
    fireEvent.click(await screen.findByRole("button", { name: "Confirm readiness" }));

    // Then
    await waitFor(() => expect(startMatch).toHaveBeenCalledWith("match-live"));
    expect(
      await screen.findByRole("button", { name: "Readiness confirmed" }),
    ).toBeDisabled();
    expect(screen.getByRole("link", { name: "Open match" })).toHaveAttribute(
      "href",
      "/arena/match/match-live",
    );
    expect(screen.getByText("Ready by")).toBeInTheDocument();
  });
  it("does not grant match entry by username alone or management to a different organizer", async () => {
    // Given
    Object.assign(session.viewer, {
      id: "unrelated",
      username: "player1",
      role: "organizer",
    });

    // When
    show(activeBoard());

    // Then
    await screen.findByRole("article");
    expect(screen.queryByText("Open match")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Confirm readiness" }),
    ).not.toBeInTheDocument();

    // When
    vi.mocked(getTournamentBoard).mockResolvedValue(createSingleEliminationFixture(2));
    fireEvent.click(screen.getByRole("button", { name: "Refresh results" }));

    // Then
    await screen.findByText("Ready to activate");
    expect(
      screen.queryByRole("button", { name: "Activate match" }),
    ).not.toBeInTheDocument();
  });
  it("uses server champion, final ranks and rating changes without sorting by points", async () => {
    // Given
    const board = createSingleEliminationFixture(2);
    board.tournament.status = "completed";
    board.bracket!.championId = "player-2";
    Object.assign(board.bracket!.slots[0], { status: "finished", winnerId: "player-2" });
    board.standings[0] = {
      ...board.standings[0],
      rank: 2,
      points: 999,
      contestRatingBefore: 1400,
      contestRatingAfter: 1388,
    };
    board.standings[1] = {
      ...board.standings[1],
      rank: 1,
      contestRatingBefore: 1500,
      contestRatingAfter: 1512,
    };

    // When
    show(board);

    // Then
    await screen.findByText("Champion");
    expect(screen.getByRole("status")).toHaveTextContent("player2");
    expect(
      within(screen.getByRole("row", { name: /player1/ })).getByText("#2"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("row", { name: /player2/ })).getByText("#1"),
    ).toBeInTheDocument();
    expect(screen.getByText("(+12)")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Activate match|Schedule replay/ }),
    ).not.toBeInTheDocument();
  });
  it.each([0, 1, 2])(
    "shows completion without a champion for %s participants, including an unresolved final",
    async (count) => {
      // Given
      const board = createSingleEliminationFixture(count);
      board.tournament.status = "completed";
      board.bracket!.slots.forEach((slot) => {
        slot.status = "closed";
      });

      // When
      show(board);

      // Then
      expect(
        await screen.findByText("Tournament completed without a champion."),
      ).toBeInTheDocument();
      expect(screen.queryByText(/^Champion:/)).not.toBeInTheDocument();
      if (count < 2)
        expect(screen.getByText("No bracket was drawn.")).toBeInTheDocument();
      else expect(screen.getByText("Closed without a winner")).toBeInTheDocument();
    },
  );
  it("keeps polling during Judge grace despite a fast clock, retains data on network failure, and retries", async () => {
    // Given
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2099-01-01T00:00:00Z"));

    // When
    show(activeBoard("running"));
    await act(async () => {});

    // Then
    expect(screen.getByRole("article")).toBeInTheDocument();

    // When
    vi.mocked(getTournamentBoard).mockRejectedValueOnce(new Error("Offline"));
    await act(async () => vi.advanceTimersByTimeAsync(5000));

    // Then
    expect(screen.getByRole("alert")).toHaveTextContent("Offline");
    expect(screen.getByRole("article")).toBeInTheDocument();

    // When
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Refresh results" })),
    );

    // Then
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    const completed = activeBoard("closed");

    // When
    completed.tournament.status = "completed";
    vi.mocked(getTournamentBoard).mockResolvedValue(completed);
    await act(async () => vi.advanceTimersByTimeAsync(5000));

    // Then
    expect(
      screen.getByText("Tournament completed without a champion."),
    ).toBeInTheDocument();

    // When
    const requests = vi.mocked(getTournamentBoard).mock.calls.length;
    await act(async () => vi.advanceTimersByTimeAsync(10_000));

    // Then
    expect(getTournamentBoard).toHaveBeenCalledTimes(requests);
  });
  it("offers retry when the initial bracket request fails", async () => {
    // Given
    vi.mocked(getTournamentBoard)
      .mockRejectedValueOnce(new Error("Unavailable"))
      .mockResolvedValue(createSingleEliminationFixture());

    // When
    render(<TournamentBoardView id="tournament-id" />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));

    // Then
    expect(
      await screen.findByRole("region", { name: "Tournament bracket" }),
    ).toBeInTheDocument();
  });
  it("reuses participation history for the snapshotted final place and contest rating", async () => {
    // Given
    vi.mocked(getTournamentHistory).mockResolvedValue({
      items: [
        createTournamentParticipationFixture({
          format: "single_elimination",
          rank: 3,
          contestRatingBefore: 1400,
          contestRatingAfter: 1395,
        }),
      ],
    });

    // When
    render(<TournamentHistory />);

    // Then
    expect(await screen.findByText("#3")).toBeInTheDocument();
    expect(screen.getByText("(-5)")).toBeInTheDocument();
  });
});
