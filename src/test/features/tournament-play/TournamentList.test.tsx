import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TournamentList } from "@/features/tournament-play/TournamentList";
import { listPublishedTournaments, getTournamentHistory } from "@/entities/tournament";
import { createPublishedTournamentFixture } from "@/test/fixtures/tournament";

vi.mock("@/entities/tournament", async (original) => ({
  ...(await original<object>()),
  listPublishedTournaments: vi.fn(),
  getTournamentHistory: vi.fn(),
}));
vi.mock("@/entities/viewer", async (original) => ({
  ...(await original<object>()),
  useViewerSession: () => ({ viewer: null }),
}));
beforeEach(() => vi.resetAllMocks());

describe("tournament hub loading and retry", () => {
  it("recovers from an initial list error and never reads signed-out participation", async () => {
    // Given
    vi.mocked(listPublishedTournaments)
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValue([createPublishedTournamentFixture()]);

    // When
    render(<TournamentList />);

    // Then
    expect(await screen.findByRole("alert")).toHaveTextContent("Offline");

    // When
    fireEvent.click(screen.getByRole("button", { name: "Retry tournaments" }));

    // Then
    await screen.findByRole("group", { name: "Competition category" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(getTournamentHistory).not.toHaveBeenCalled();
  });
  it("shows the empty server catalog without inventing a competition", async () => {
    // Given
    vi.mocked(listPublishedTournaments).mockResolvedValue([]);

    // When
    render(<TournamentList />);

    // Then
    await waitFor(() =>
      expect(screen.getByText("No tournaments have been published.")).toBeInTheDocument(),
    );
    expect(
      screen.queryByRole("region", { name: "Featured tournament" }),
    ).not.toBeInTheDocument();
  });
});
