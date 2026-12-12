import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTournamentHistory } from "@/entities/tournament";
import { TournamentHistory } from "@/features/tournament-play/TournamentHistory";
import { createTournamentParticipationFixture } from "@/test/fixtures/tournament";
import { createDeferred } from "@/test/helpers/deferred";
import type { TournamentHistoryPage } from "@/entities/tournament";

const session = vi.hoisted(() => ({
  viewer: { id: "alice-id" } as { id: string } | null,
}));
vi.mock("@/entities/viewer", () => ({
  useViewerSession: () => ({ viewer: session.viewer }),
}));
vi.mock("@/entities/tournament", async (original) => ({
  ...(await original<object>()),
  getTournamentHistory: vi.fn(),
}));
beforeEach(() => {
  vi.resetAllMocks();
  session.viewer = { id: "alice-id" };
});

describe("tournament participation history", () => {
  it("shows the supplied contest rating change and rank next to a completed result", async () => {
    vi.mocked(getTournamentHistory).mockResolvedValue({
      items: [
        createTournamentParticipationFixture({
          rank: 5,
          contestRatingBefore: 1000,
          contestRatingAfter: 1016,
        }),
      ],
    });
    render(<TournamentHistory />);
    expect(await screen.findByText("Contest rating:")).toBeInTheDocument();
    expect(screen.getByText("1,000 → 1,016")).toBeInTheDocument();
    expect(screen.getByText("(+16)")).toBeInTheDocument();
    expect(screen.getByText("#5")).toBeInTheDocument();
  });

  it("does not invent a rank or rating for a new participant", async () => {
    vi.mocked(getTournamentHistory).mockResolvedValue({
      items: [
        createTournamentParticipationFixture({
          rank: undefined,
          played: 0,
          wins: 0,
          draws: 0,
          points: 0,
          contestRatingBefore: null,
          contestRatingAfter: null,
        }),
      ],
    });
    render(<TournamentHistory />);
    expect(await screen.findByText("No rating change available")).toBeInTheDocument();
    expect(screen.queryByText("Rank")).not.toBeInTheDocument();
    expect(screen.queryByText("#1")).not.toBeInTheDocument();
  });

  it("does not fetch private history for a signed-out viewer", () => {
    session.viewer = null;
    render(<TournamentHistory />);
    expect(getTournamentHistory).not.toHaveBeenCalled();
    expect(screen.queryByText("Your participation history")).not.toBeInTheDocument();
  });

  it("renders legacy missing timestamps and participation statistics", async () => {
    vi.mocked(getTournamentHistory).mockResolvedValue({
      items: [
        createTournamentParticipationFixture({
          joinedAt: undefined,
          completedAt: undefined,
        }),
      ],
    });
    render(<TournamentHistory />);
    expect(await screen.findByRole("link", { name: "Autumn Cup" })).toHaveAttribute(
      "href",
      "/tournaments/tournament-id",
    );
    expect(screen.getAllByText("Not recorded")).toHaveLength(2);
    expect(screen.getByText("Played")).toBeInTheDocument();
    expect(screen.getByText("Points")).toBeInTheDocument();
  });

  it("deduplicates cursor pages and prevents concurrent load-more requests", async () => {
    const first = createTournamentParticipationFixture();
    const second = createTournamentParticipationFixture({
      tournamentId: "second",
      title: "Winter Cup",
    });
    const pending = createDeferred<TournamentHistoryPage>();
    vi.mocked(getTournamentHistory)
      .mockResolvedValueOnce({ items: [first], nextCursor: "next" })
      .mockReturnValueOnce(pending.promise);
    render(<TournamentHistory />);
    const more = await screen.findByRole("button", { name: "Load more history" });
    fireEvent.click(more);
    fireEvent.click(more);
    expect(getTournamentHistory).toHaveBeenCalledTimes(2);
    expect(getTournamentHistory).toHaveBeenLastCalledWith(
      "next",
      expect.any(AbortSignal),
    );
    await act(async () => pending.resolve({ items: [first, second] }));
    expect(screen.getAllByRole("link", { name: "Autumn Cup" })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Winter Cup" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Load more history" }),
    ).not.toBeInTheDocument();
  });

  it("preserves loaded history when a later page fails and retries the same cursor", async () => {
    vi.mocked(getTournamentHistory)
      .mockResolvedValueOnce({
        items: [createTournamentParticipationFixture()],
        nextCursor: "next",
      })
      .mockRejectedValueOnce(new Error("History is temporarily unavailable"))
      .mockResolvedValueOnce({ items: [] });
    render(<TournamentHistory />);
    fireEvent.click(await screen.findByRole("button", { name: "Load more history" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("temporarily unavailable");
    expect(screen.getByRole("link", { name: "Autumn Cup" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(getTournamentHistory).toHaveBeenCalledTimes(3));
    expect(getTournamentHistory).toHaveBeenLastCalledWith(
      "next",
      expect.any(AbortSignal),
    );
  });

  it("clears private history when the signed-in account changes and ignores late responses", async () => {
    const pending = createDeferred<TournamentHistoryPage>();
    vi.mocked(getTournamentHistory)
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce({ items: [] });
    const { rerender } = render(<TournamentHistory />);
    const signal = vi.mocked(getTournamentHistory).mock.calls[0][1];
    session.viewer = { id: "bob-id" };
    rerender(<TournamentHistory />);
    expect(signal?.aborted).toBe(true);
    await act(async () =>
      pending.resolve({ items: [createTournamentParticipationFixture()] }),
    );
    expect(
      await screen.findByText("You have not joined any tournaments yet."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Autumn Cup" })).not.toBeInTheDocument();
  });
});
