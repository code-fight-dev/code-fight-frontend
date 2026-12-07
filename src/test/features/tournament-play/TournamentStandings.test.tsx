import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TournamentStandings } from "@/features/tournament-play/ui/TournamentStandings";
import { createTournamentStandingFixture } from "@/test/fixtures/tournament";

describe("contest standings and ratings", () => {
  it("shows a new participant without rating history without a made-up starting rating", () => {
    render(<TournamentStandings standings={[createTournamentStandingFixture()]} />);
    expect(
      screen.getByRole("columnheader", { name: "Contest rating" }),
    ).toBeInTheDocument();
    expect(screen.getByText("No rating change available")).toBeInTheDocument();
    expect(screen.queryByText("1,000")).not.toBeInTheDocument();
  });

  it("uses Backend ranks and row order instead of calculating places from ratings", () => {
    render(
      <TournamentStandings
        standings={[
          createTournamentStandingFixture({
            rank: 7,
            contestRatingBefore: 1000,
            contestRatingAfter: 1016,
          }),
          createTournamentStandingFixture({
            userId: "bob-id",
            username: "bob",
            rank: 2,
            contestRatingBefore: 1800,
            contestRatingAfter: 1792,
          }),
        ]}
      />,
    );
    const rows = screen.getAllByRole("row").slice(1);
    expect(within(rows[0]).getByRole("rowheader", { name: "alice" })).toBeInTheDocument();
    expect(within(rows[0]).getByText("#7")).toBeInTheDocument();
    expect(within(rows[0]).getByText("1,000 → 1,016")).toBeInTheDocument();
    expect(within(rows[1]).getByText("#2")).toBeInTheDocument();
    expect(within(rows[1]).getByText("(-8)")).toBeInTheDocument();
  });

  it("preserves tied standings supplied by Backend", () => {
    render(
      <TournamentStandings
        standings={[
          createTournamentStandingFixture({ rank: 1 }),
          createTournamentStandingFixture({ userId: "bob-id", username: "bob", rank: 1 }),
        ]}
      />,
    );
    expect(screen.getAllByText("#1")).toHaveLength(2);
    expect(screen.queryByText("#2")).not.toBeInTheDocument();
  });

  it("does not infer a missing rank from the row index", () => {
    render(
      <TournamentStandings
        standings={[createTournamentStandingFixture({ rank: undefined })]}
      />,
    );
    expect(screen.getByRole("cell", { name: "—" })).toBeInTheDocument();
    expect(screen.queryByText("#1")).not.toBeInTheDocument();
  });
});
