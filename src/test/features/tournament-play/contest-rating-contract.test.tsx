import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getViewerProfile } from "@/entities/viewer";
import { getTournamentBoard } from "@/entities/tournament";
import { TournamentStandings } from "@/features/tournament-play/ui/TournamentStandings";
import { StatsCards } from "@/views/viewer-profile/ui/StatsCards";
import { createViewerProfileFixture } from "@/test/fixtures/viewer";
import {
  createTournamentBoardFixture,
  createTournamentStandingFixture,
} from "@/test/fixtures/tournament";

afterEach(() => vi.unstubAllGlobals());

describe("independent Backend rating contracts", () => {
  it.each([
    {
      name: "a participant with different duel and contest ratings",
      duel: 1875,
      duelText: "1,875",
      before: 1000,
      after: 1016,
    },
    {
      name: "a new participant without contest rating history",
      duel: 1000,
      duelText: "1,000",
      before: null,
      after: null,
    },
  ])(
    "keeps labels and values separate for $name",
    async ({ duel, duelText, before, after }) => {
      const profile = createViewerProfileFixture();
      profile.stats.eloRating = duel;
      const board = createTournamentBoardFixture({
        standings: [
          createTournamentStandingFixture({
            userId: profile.id,
            username: profile.username,
            rank: 7,
            contestRatingBefore: before,
            contestRatingAfter: after,
          }),
        ],
      });
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) =>
          Response.json(url.includes("/users/") ? { profile } : board),
        ),
      );
      const parsedProfile = await getViewerProfile(profile.username);
      const parsedBoard = await getTournamentBoard(board.tournament.id);
      expect(parsedProfile).not.toBeNull();
      render(
        <>
          <StatsCards stats={parsedProfile!.stats} />
          <TournamentStandings standings={parsedBoard.standings} />
        </>,
      );
      const duelCard = screen.getByText("Duel rating").closest("article")!;
      expect(within(duelCard).getByText(duelText)).toBeInTheDocument();
      const result = screen.getAllByRole("row")[1];
      expect(within(result).getByText("#7")).toBeInTheDocument();
      expect(
        screen.getByRole("columnheader", { name: "Contest rating" }),
      ).toBeInTheDocument();
      if (after === null) {
        expect(
          within(result).getByText("No rating change available"),
        ).toBeInTheDocument();
        expect(within(result).queryByText(duelText)).not.toBeInTheDocument();
      } else {
        expect(within(result).getByText("1,000 → 1,016")).toBeInTheDocument();
        expect(within(result).getByText("(+16)")).toBeInTheDocument();
        expect(within(result).queryByText(duelText)).not.toBeInTheDocument();
      }
    },
  );
});
