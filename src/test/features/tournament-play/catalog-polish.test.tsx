import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  filterTournamentCatalog,
  getFeaturedTournament,
  getTournamentFormatLabel,
} from "@/features/tournament-play/model/catalog";
import { TournamentHub } from "@/features/tournament-play/ui/TournamentHub";
import { TournamentStandings } from "@/features/tournament-play/ui/TournamentStandings";
import { TournamentMatchActions } from "@/features/tournament-play/ui/TournamentMatchActions";
import {
  createPublishedTournamentFixture,
  createTournamentParticipationFixture,
  createTournamentStandingFixture,
} from "@/test/fixtures/tournament";

vi.mock("@/entities/viewer", async (original) => ({
  ...(await original<object>()),
  getViewerProfile: async () => null,
}));

const items = [
  createPublishedTournamentFixture({
    id: "live",
    title: "Live Algorithms",
    status: "running",
    format: "shared_problem_set",
  }),
  createPublishedTournamentFixture({
    id: "future",
    title: "Winter Duels",
    format: "single_elimination",
  }),
  createPublishedTournamentFixture({
    id: "past",
    title: "Past League",
    status: "completed",
    format: "round_robin",
  }),
];

describe("bounded tournament catalog", () => {
  it("filters by server status even when registration dates are in the past", () => {
    // When
    const matchingIds = filterTournamentCatalog(
      items,
      "upcoming",
      "  WINTER ",
      "single_elimination",
    ).map((item) => item.id);

    // Then
    expect(matchingIds).toEqual(["future"]);
    expect(filterTournamentCatalog(items, "live", "", "round_robin")).toEqual([]);
  });
  it("features live events before scheduled ones and preserves the source order", () => {
    // When
    const featured = getFeaturedTournament(items);

    // Then
    expect(featured?.id).toBe("live");
    expect(
      getFeaturedTournament(items.filter((item) => item.status !== "running"))?.id,
    ).toBe("future");
    expect(items.map((item) => item.id)).toEqual(["live", "future", "past"]);
    expect(getFeaturedTournament([items[2]])).toBeUndefined();
    expect(getTournamentFormatLabel(undefined)).toBe("Round robin");
  });
  it("exposes limited-list search, category and format filters without a fake global total", () => {
    // Given
    render(<TournamentHub items={items} />);
    const catalog = screen.getByRole("region", { name: "Tournament catalog" });

    expect(
      within(catalog).getByRole("link", { name: "Live Algorithms" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "My Contests" })).not.toBeInTheDocument();

    // When
    fireEvent.click(screen.getByRole("button", { name: "Upcoming" }));

    // Then
    expect(
      within(catalog).getByRole("link", { name: "Winter Duels" }),
    ).toBeInTheDocument();

    // When
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search loaded tournaments" }),
      { target: { value: "missing" } },
    );

    // Then
    expect(screen.getByText("No matching tournaments in this list")).toBeInTheDocument();

    // When
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Tournament format filter" }), {
      target: { value: "round_robin" },
    });

    // Then
    expect(
      within(catalog).queryByRole("link", { name: "Winter Duels" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/up to 50 recent tournaments/)).toBeInTheDocument();
  });
  it("uses signed-in server participation and follows its cursor", () => {
    // Given
    const loadMore = vi.fn();
    const history = {
      page: {
        items: [
          createTournamentParticipationFixture({ title: "My previous contest", rank: 7 }),
        ],
        nextCursor: "opaque-cursor",
      },
      loading: false,
      error: "",
      retry: vi.fn(),
      loadMore,
    };

    // When
    render(<TournamentHub items={items} history={history} />);
    fireEvent.click(screen.getByRole("button", { name: "My Contests" }));

    // Then
    expect(screen.getByText("#7")).toBeInTheDocument();

    // When
    fireEvent.click(screen.getByRole("button", { name: "Load more history" }));

    // Then
    expect(loadMore).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: "My previous contest" })).toHaveAttribute(
      "href",
      "/tournaments/tournament-id",
    );
  });
  it("features only a tournament belonging to the selected upcoming/live category", () => {
    // Given
    render(<TournamentHub items={items} />);

    expect(
      within(screen.getByRole("region", { name: "Featured tournament" })).getByText(
        "Live Algorithms",
      ),
    ).toBeInTheDocument();

    // When
    fireEvent.click(screen.getByRole("button", { name: "Completed" }));

    // Then
    expect(
      screen.queryByRole("region", { name: "Featured tournament" }),
    ).not.toBeInTheDocument();

    // When
    fireEvent.click(screen.getByRole("button", { name: "Upcoming" }));
    const featured = screen.getByRole("region", { name: "Featured tournament" });

    // Then
    expect(within(featured).getByText("Winter Duels")).toBeInTheDocument();
    expect(within(featured).queryByText("Live Algorithms")).not.toBeInTheDocument();
  });
});

describe("participant results and replay privacy", () => {
  it("keeps server ranks and metrics while filtering and viewing a participant", async () => {
    // Given
    render(
      <TournamentStandings
        format="shared_problem_set"
        viewerId="alice-id"
        standings={[
          createTournamentStandingFixture({
            rank: 7,
            solved: 9,
            penaltySeconds: 9876,
            judgedSubmissions: 17,
          }),
          createTournamentStandingFixture({
            userId: "bob-id",
            username: "bob",
            rank: 2,
            solved: 1,
            penaltySeconds: 15,
            judgedSubmissions: 3,
          }),
        ]}
      />,
    );
    const row = screen.getByRole("rowheader", { name: "alice" }).closest("tr")!;

    expect(row).toHaveAttribute("data-viewer", "true");
    expect(within(row).getByRole("link", { name: "alice" })).toHaveAttribute(
      "href",
      "/u/alice",
    );

    // When
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "View results for bob" })),
    );

    // Then
    expect(
      within(screen.getByRole("region", { name: "bob's result" })).getByText("#2"),
    ).toBeInTheDocument();

    // When
    fireEvent.change(screen.getByRole("searchbox", { name: "Find a participant" }), {
      target: { value: "alice" },
    });

    // Then
    expect(screen.queryByRole("rowheader", { name: "bob" })).not.toBeInTheDocument();
    expect(within(row).getByText("#7")).toBeInTheDocument();
  });
  it("offers replays only to the fixture participant after the tournament is completed", () => {
    // Given
    const props = {
      fixture: {
        id: "fixture",
        player1: "alice",
        player2: "bob",
        status: "finished",
        matchId: "match-id",
        readyDeadlineAt: null,
      },
      status: "running" as const,
      participant: true,
      canSchedule: false,
      busy: false,
      confirmedMatches: [],
      onSchedule: vi.fn(),
      onReady: vi.fn(),
    };

    // When
    const { rerender } = render(<TournamentMatchActions {...props} />);

    // Then
    expect(screen.queryByRole("link", { name: "View replay" })).not.toBeInTheDocument();

    // When
    rerender(<TournamentMatchActions {...props} status="completed" />);

    // Then
    expect(screen.getByRole("link", { name: "View replay" })).toHaveAttribute(
      "href",
      "/arena/replay/match-id",
    );

    // When
    rerender(
      <TournamentMatchActions {...props} status="completed" participant={false} />,
    );

    // Then
    expect(screen.queryByRole("link", { name: "View replay" })).not.toBeInTheDocument();
  });
});
