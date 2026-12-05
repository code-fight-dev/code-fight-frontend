import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  getBracketRoundLabel,
  getBracketRounds,
  getInitialBracketRound,
} from "@/features/tournament-play/model/bracketPresentation";
import { TournamentBracketView } from "@/features/tournament-play/ui/TournamentBracketView";
import { createSingleEliminationFixture } from "@/test/fixtures/tournament";

describe("bracket round presentation", () => {
  it.each([
    [2, ["Final"]],
    [3, ["Semifinals", "Final"]],
    [5, ["Quarterfinals", "Semifinals", "Final"]],
    [16, ["Round of 16", "Quarterfinals", "Semifinals", "Final"]],
  ] as const)(
    "names the stored rounds for %s participants, including byes",
    (count, labels) => {
      // When
      const rounds = getBracketRounds(
        createSingleEliminationFixture(count).bracket!.slots.reverse(),
      );

      // Then
      expect(rounds.map((round) => getBracketRoundLabel(round, rounds))).toEqual(labels);
    },
  );
  it.each(["ready", "pending", "running", "replay_required"])(
    "selects the participant's unique %s match",
    (status) => {
      // Given
      const slots = createSingleEliminationFixture(8).bracket!.slots;
      slots[0].status = "finished";
      Object.assign(slots[4], { player1Id: "player-1", player1: "player1", status });

      // When
      const round = getInitialBracketRound(slots, "running", "player-1");

      // Then
      expect(round).toBe(2);
    },
  );
  it("falls back to the first round for a spectator or ambiguous active matches", () => {
    // Given
    const slots = createSingleEliminationFixture(8).bracket!.slots;
    Object.assign(slots[4], {
      player1Id: "player-1",
      player1: "player1",
      status: "ready",
    });

    // When
    const round = getInitialBracketRound(slots, "running", "player-1");

    // Then
    expect(round).toBe(1);
    expect(getInitialBracketRound(slots, "running")).toBe(1);

    // When
    slots[0].status = "bye";
    slots[4].status = "waiting";

    // Then
    expect(getInitialBracketRound(slots, "running", "player-1")).toBe(1);
  });
  it("uses the final for completed tournaments, independently of a champion", () => {
    // Given
    const slots = createSingleEliminationFixture(16).bracket!.slots;

    // When
    const round = getInitialBracketRound(slots, "completed", "player-1");

    // Then
    expect(round).toBe(4);
  });
});

function props(count = 16) {
  const board = createSingleEliminationFixture(count);
  return {
    bracket: board.bracket!,
    fixtures: board.fixtures,
    standings: board.standings,
    status: board.tournament.status,
    canManage: false,
    busy: false,
    confirmedMatches: [],
    onSchedule: vi.fn(),
    onReady: vi.fn(),
  };
}
describe("bracket round selection and results", () => {
  it("opens a deep-linked round and preserves a later explicit selection during polling", () => {
    // Given
    window.history.replaceState(null, "", "#bracket-slot-slot-3-1");
    try {
      const initial = props(16);

      // When
      const { rerender } = render(<TournamentBracketView {...initial} />);

      // Then
      expect(screen.getByRole("combobox", { name: "Round" })).toHaveValue("3");

      // When
      fireEvent.change(screen.getByRole("combobox", { name: "Round" }), {
        target: { value: "1" },
      });
      rerender(
        <TournamentBracketView {...initial} bracket={structuredClone(initial.bracket)} />,
      );

      // Then
      expect(screen.getByRole("combobox", { name: "Round" })).toHaveValue("1");
    } finally {
      window.history.replaceState(null, "", window.location.pathname);
    }
  });
  it("switches rounds and preserves the user's choice through polling and completion", () => {
    // Given
    const initial = props();

    // When
    const { rerender } = render(<TournamentBracketView {...initial} />);

    // Then
    expect(screen.getByRole("combobox", { name: "Round" })).toHaveValue("1");

    // When
    fireEvent.change(screen.getByRole("combobox", { name: "Round" }), {
      target: { value: "3" },
    });
    rerender(
      <TournamentBracketView {...initial} bracket={structuredClone(initial.bracket)} />,
    );

    // Then
    expect(screen.getByRole("combobox", { name: "Round" })).toHaveValue("3");

    // When
    rerender(
      <TournamentBracketView
        {...initial}
        status="completed"
        bracket={structuredClone(initial.bracket)}
      />,
    );

    // Then
    expect(screen.getByRole("combobox", { name: "Round" })).toHaveValue("3");
  });
  it("initializes the round when the server first publishes the bracket after the draw", () => {
    // Given
    const initial = props(8);
    initial.bracket.slots[0].status = "finished";
    Object.assign(initial.bracket.slots[4], {
      player1Id: "player-1",
      player1: "player1",
      status: "pending",
    });

    // When
    const { rerender } = render(
      <TournamentBracketView
        {...initial}
        viewerId="player-1"
        bracket={{ championId: null, slots: [] }}
      />,
    );

    // Then
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();

    // When
    rerender(<TournamentBracketView {...initial} viewerId="player-1" />);

    // Then
    expect(screen.getByRole("combobox", { name: "Round" })).toHaveValue("2");
  });
  it("shows the supplied champion and opens the final for a completed bracket", () => {
    // Given
    const initial = props(8);
    initial.bracket.championId = "player-3";

    // When
    render(<TournamentBracketView {...initial} status="completed" />);

    // Then
    expect(within(screen.getByRole("status")).getByText("player3")).toBeInTheDocument();
    expect(screen.getByText("Champion")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Round" })).toHaveValue("3");
  });
  it("keeps an undecided final neutral, even when another slot has a winner", () => {
    // Given
    const initial = props(8);
    initial.bracket.slots[0].winnerId = initial.bracket.slots[0].player1Id;

    // When
    render(<TournamentBracketView {...initial} status="completed" />);

    // Then
    expect(screen.getByRole("status")).toHaveTextContent("No champion");
    expect(screen.queryByText("Champion", { exact: true })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Round" })).toHaveValue("3");
  });
});
