import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getTournamentBoard,
  getTournamentHistory,
  publishSharedProblemSet,
} from "@/entities/tournament";
import {
  createSharedContestFixture,
  createTournamentParticipationFixture,
} from "@/test/fixtures/tournament";

afterEach(() => vi.unstubAllGlobals());
function respond(body: unknown) {
  const fetch = vi.fn().mockResolvedValue(Response.json(body));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("shared problem-set API contract", () => {
  it("sends ordered task slugs, version and all schedule fields without a round-robin taskSlug", async () => {
    const fetch = respond({});
    const schedule = {
      registrationClosesAt: "2026-12-01T17:00:00Z",
      startsAt: "2026-12-01T18:00:00Z",
      endsAt: "2026-12-01T19:00:00Z",
    };
    await publishSharedProblemSet(
      "contest/id",
      7,
      ["signal-stabilizer", "mirror-log"],
      schedule,
    );
    expect(fetch.mock.calls[0][0]).toContain(
      "/organizer/tournaments/contest%2Fid/status",
    );
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      status: "published",
      format: "shared_problem_set",
      expectedConfigVersion: 7,
      taskSlugs: ["signal-stabilizer", "mirror-log"],
      ...schedule,
    });
  });
  it("preserves Backend problem order and scores, including nonsequential ranks", async () => {
    const board = createSharedContestFixture();
    respond(board);
    expect(await getTournamentBoard("tournament-id")).toEqual(board);
  });
  it("accepts a hidden problem list before the start", async () => {
    const board = createSharedContestFixture({ problems: [] });
    respond(board);
    expect((await getTournamentBoard("tournament-id")).problems).toEqual([]);
  });
  it.each([
    { solved: "1" },
    { penaltySeconds: -1 },
    { judgedSubmissions: 1.5 },
    { solved: undefined },
  ])("rejects invalid shared scores: %j", async (invalid) => {
    const board = createSharedContestFixture();
    respond({ ...board, standings: [{ ...board.standings[0], ...invalid }] });
    await expect(getTournamentBoard("tournament-id")).rejects.toThrow(
      "Invalid tournament results",
    );
  });
  it("rejects a malformed problem position", async () => {
    const board = createSharedContestFixture();
    respond({ ...board, problems: [{ ...board.problems![0], position: 0 }] });
    await expect(getTournamentBoard("tournament-id")).rejects.toThrow(
      "Invalid tournament results",
    );
  });
  it("preserves the snapshotted final result in history", async () => {
    const item = createTournamentParticipationFixture({
      format: "shared_problem_set",
      rank: 5,
      solved: 2,
      penaltySeconds: 1300,
      contestRatingBefore: 1200,
      contestRatingAfter: 1211,
    });
    respond({ items: [item] });
    expect((await getTournamentHistory()).items).toEqual([item]);
  });
});
