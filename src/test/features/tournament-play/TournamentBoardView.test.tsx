import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getTournamentBoard,
  joinTournament,
  changeTournamentStatus,
} from "@/entities/tournament";
import { startMatch } from "@/entities/match/client";
import { TournamentBoardView } from "@/features/tournament-play/TournamentBoardView";
import { TOURNAMENT_POLL_INTERVAL_MS } from "@/features/tournament-play/model/useTournamentBoard";
import { ManagementError } from "@/shared/api/management";
import {
  createTournamentBoardFixture,
  createPublishedTournamentFixture,
  createTournamentScenarios,
} from "@/test/fixtures/tournament";

const session = vi.hoisted(() => ({
  viewer: { id: "alice-id", username: "alice", role: "user" },
}));
vi.mock("@/entities/viewer", () => ({
  useViewerSession: () => ({ viewer: session.viewer, isLoading: false }),
}));
vi.mock("@/entities/tournament", async (original) => ({
  ...(await original<object>()),
  getTournamentBoard: vi.fn(),
  joinTournament: vi.fn(),
  changeTournamentStatus: vi.fn(),
  scheduleTournamentMatch: vi.fn(),
}));
vi.mock("@/entities/match/client", () => ({ startMatch: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(session.viewer, { id: "alice-id", username: "alice", role: "user" });
});
afterEach(() => vi.restoreAllMocks());

describe("tournament board schedules and server state", () => {
  it("clears a failed initial GET after a successful completed poll and stops polling", async () => {
    // Given
    vi.useFakeTimers();
    try {
      const { completed } = createTournamentScenarios();
      vi.mocked(getTournamentBoard)
        .mockRejectedValueOnce(new Error("Board is unavailable"))
        .mockResolvedValue(completed);
      render(<TournamentBoardView id="tournament-id" />);
      await act(async () => {});
      expect(screen.getByRole("alert")).toHaveTextContent("Board is unavailable");
      expect(
        screen.queryByRole("heading", { name: completed.tournament.title }),
      ).not.toBeInTheDocument();

      // When
      await act(async () => vi.advanceTimersByTimeAsync(TOURNAMENT_POLL_INTERVAL_MS));

      // Then
      expect(
        screen.getByRole("heading", { name: completed.tournament.title }),
      ).toBeInTheDocument();
      expect(screen.getByText("Completed:")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();

      // When
      await act(async () => vi.advanceTimersByTimeAsync(TOURNAMENT_POLL_INTERVAL_MS * 3));

      // Then
      expect(getTournamentBoard).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the upcoming schedule and leaves registration to the server despite a skewed browser clock", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2099-01-01T00:00:00Z"));
    vi.mocked(getTournamentBoard).mockResolvedValue(createTournamentScenarios().upcoming);
    render(<TournamentBoardView id="tournament-id" />);
    expect(await screen.findByText("Upcoming")).toBeInTheDocument();
    expect(screen.getByText("Scheduled start:")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Join tournament" })).toBeEnabled();
    expect(screen.queryByText("Registration open")).not.toBeInTheDocument();
  });

  it("keeps Join disabled after a confirmed 409 even when refresh still returns published", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2000-01-01T00:00:00Z"));
    const { upcoming, registrationClosed } = createTournamentScenarios();
    vi.mocked(getTournamentBoard)
      .mockResolvedValueOnce(upcoming)
      .mockResolvedValue(registrationClosed);
    vi.mocked(joinTournament).mockRejectedValue(
      new ManagementError("Registration is closed", 409),
    );
    render(<TournamentBoardView id="tournament-id" />);
    fireEvent.click(await screen.findByRole("button", { name: "Join tournament" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Registration is closed");
    await waitFor(() => expect(getTournamentBoard).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Refresh results" })).toBeEnabled(),
    );
    expect(screen.getByRole("button", { name: "Join tournament" })).toBeDisabled();
    expect(screen.getByText("Registration unavailable")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Registration is closed");
    fireEvent.click(screen.getByRole("button", { name: "Refresh results" }));
    await waitFor(() => expect(getTournamentBoard).toHaveBeenCalledTimes(3));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Join tournament" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Join tournament" }));
    expect(joinTournament).toHaveBeenCalledTimes(1);
  });

  it("keeps the confirmed refusal through automatic board polling", async () => {
    vi.useFakeTimers();
    try {
      const { registrationClosed } = createTournamentScenarios();
      vi.mocked(getTournamentBoard).mockResolvedValue(registrationClosed);
      vi.mocked(joinTournament).mockRejectedValue(new ManagementError("Conflict", 409));
      render(<TournamentBoardView id="tournament-id" />);
      await act(async () => {});
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Join tournament" }));
      });
      await act(async () => vi.advanceTimersByTimeAsync(5_000));
      expect(getTournamentBoard).toHaveBeenCalledTimes(3);
      expect(screen.getByRole("button", { name: "Join tournament" })).toBeDisabled();
      expect(joinTournament).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    new ManagementError("Temporarily unavailable", 503),
    new Error("Network failure"),
  ])("allows retrying registration after a transient failure: %s", async (error) => {
    vi.mocked(getTournamentBoard).mockResolvedValue(createTournamentScenarios().upcoming);
    vi.mocked(joinTournament).mockRejectedValue(error);
    render(<TournamentBoardView id="tournament-id" />);
    fireEvent.click(await screen.findByRole("button", { name: "Join tournament" }));
    await waitFor(() => expect(getTournamentBoard).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Join tournament" })).toBeEnabled(),
    );
    expect(screen.queryByText("Registration unavailable")).not.toBeInTheDocument();
  });

  it("allows a new registration attempt after the server changes the tournament configuration", async () => {
    const { registrationClosed } = createTournamentScenarios();
    vi.mocked(getTournamentBoard).mockResolvedValue(registrationClosed);
    vi.mocked(joinTournament).mockRejectedValue(new ManagementError("Conflict", 409));
    render(<TournamentBoardView id="tournament-id" />);
    fireEvent.click(await screen.findByRole("button", { name: "Join tournament" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Refresh results" })).toBeEnabled(),
    );
    expect(screen.getByRole("button", { name: "Join tournament" })).toBeDisabled();
    vi.mocked(getTournamentBoard).mockResolvedValue({
      ...registrationClosed,
      tournament: {
        ...registrationClosed.tournament,
        configVersion: registrationClosed.tournament.configVersion + 1,
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Refresh results" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Join tournament" })).toBeEnabled(),
    );
    expect(screen.queryByText("Registration unavailable")).not.toBeInTheDocument();
  });

  it("does not apply another player's confirmed registration refusal", async () => {
    vi.mocked(getTournamentBoard).mockResolvedValue(
      createTournamentScenarios().registrationClosed,
    );
    vi.mocked(joinTournament).mockRejectedValue(new ManagementError("Conflict", 409));
    const { rerender } = render(<TournamentBoardView id="tournament-id" />);
    fireEvent.click(await screen.findByRole("button", { name: "Join tournament" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Refresh results" })).toBeEnabled(),
    );
    expect(screen.getByRole("button", { name: "Join tournament" })).toBeDisabled();
    session.viewer.id = "bob-id";
    session.viewer.username = "bob";
    rerender(<TournamentBoardView id="tournament-id" />);
    expect(screen.getByRole("button", { name: "Join tournament" })).toBeEnabled();
  });

  it("reconciles an elapsed readiness deadline and removes readiness actions", async () => {
    const { readyDeadlineElapsed } = createTournamentScenarios();
    const pending = {
      ...readyDeadlineElapsed,
      fixtures: readyDeadlineElapsed.fixtures.map((fixture) => ({
        ...fixture,
        status: "pending",
        readyDeadlineAt: "2000-01-01T00:00:00Z",
      })),
    };
    vi.mocked(getTournamentBoard)
      .mockResolvedValueOnce(pending)
      .mockResolvedValue(readyDeadlineElapsed);
    vi.mocked(startMatch).mockRejectedValue(
      new ManagementError("The readiness deadline has elapsed", 409),
    );
    render(<TournamentBoardView id="tournament-id" />);
    fireEvent.click(await screen.findByRole("button", { name: "Confirm readiness" }));
    expect(await screen.findByText("Cancelled")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("readiness deadline");
    expect(
      screen.queryByRole("button", { name: "Confirm readiness" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open match" })).not.toBeInTheDocument();
    expect(getTournamentBoard).toHaveBeenCalledTimes(2);
  });

  it("shows the completed timestamp and no registration or activation actions", async () => {
    session.viewer.role = "admin";
    vi.mocked(getTournamentBoard).mockResolvedValue(
      createTournamentScenarios().completed,
    );
    render(<TournamentBoardView id="tournament-id" />);
    expect(await screen.findByText("Completed:")).toBeInTheDocument();
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: /Join tournament|Activate match|Finalize tournament/,
      }),
    ).not.toBeInTheDocument();
  });

  it("does not offer manual lifecycle controls on a scheduled tournament", async () => {
    session.viewer.role = "admin";
    vi.mocked(getTournamentBoard).mockResolvedValue(createTournamentScenarios().upcoming);
    render(<TournamentBoardView id="tournament-id" />);
    await screen.findByText("Upcoming");
    expect(
      screen.queryByRole("button", { name: "Close registration and start" }),
    ).not.toBeInTheDocument();
    expect(changeTournamentStatus).not.toHaveBeenCalled();
  });

  it("retains manual tournament controls", async () => {
    session.viewer.role = "admin";
    vi.mocked(getTournamentBoard).mockResolvedValue(
      createTournamentBoardFixture({
        tournament: createPublishedTournamentFixture({
          startsAt: null,
          endsAt: null,
          registrationClosesAt: null,
        }),
        standings: ["alice", "bob"].map((username) => ({
          userId: `${username}-id`,
          username,
          played: 0,
          wins: 0,
          draws: 0,
          points: 0,
        })),
      }),
    );
    render(<TournamentBoardView id="tournament-id" />);
    expect(
      await screen.findByRole("button", { name: "Close registration and start" }),
    ).toBeEnabled();
    expect(screen.getByText("Manual schedule")).toBeInTheDocument();
  });
});
