import { afterEach, describe, expect, it, vi } from "vitest";
import {
  changeTournamentStatus,
  getTournamentBoard,
  getTournamentHistory,
  listPublishedTournaments,
} from "@/entities/tournament";
import {
  createPublishedTournamentFixture,
  createTournamentBoardFixture,
  createTournamentParticipationFixture,
  createTournamentStandingFixture,
} from "@/test/fixtures/tournament";

afterEach(() => vi.unstubAllGlobals());

function respond(body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(Response.json(body));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("tournament schedule and history API contract", () => {
  it("retains Backend contest ratings and standing in board results", async () => {
    const board = createTournamentBoardFixture({
      standings: [
        createTournamentStandingFixture({
          rank: 7,
          contestRatingBefore: 1220,
          contestRatingAfter: 1234,
        }),
      ],
    });
    respond(board);
    expect(await getTournamentBoard("tournament-id")).toEqual(board);
  });

  it("retains Backend contest ratings and standing in participation history", async () => {
    const item = createTournamentParticipationFixture({
      rank: 5,
      contestRatingBefore: 1500,
      contestRatingAfter: 1484,
    });
    respond({ items: [item] });
    expect((await getTournamentHistory()).items).toEqual([item]);
  });

  it("accepts legacy history without contest rating fields without filling them in", async () => {
    const item = createTournamentParticipationFixture();
    delete item.contestRatingBefore;
    delete item.contestRatingAfter;
    respond({ items: [item] });
    const result = (await getTournamentHistory()).items[0];
    expect(result).not.toHaveProperty("contestRatingBefore");
    expect(result).not.toHaveProperty("contestRatingAfter");
  });

  it.each([
    { contestRatingAfter: "1016" },
    { contestRatingBefore: false },
    { rank: 0 },
    { rank: 1.5 },
  ])(
    "rejects malformed contest results in the board and history: %j",
    async (invalid) => {
      respond({
        ...createTournamentBoardFixture(),
        standings: [{ ...createTournamentStandingFixture(), ...invalid }],
      });
      await expect(getTournamentBoard("tournament-id")).rejects.toThrow(
        "Invalid tournament results",
      );
      respond({ items: [{ ...createTournamentParticipationFixture(), ...invalid }] });
      await expect(getTournamentHistory()).rejects.toThrow("Invalid tournament history");
    },
  );

  it("retains the catalog schedule and nullable completion time", async () => {
    const tournament = createPublishedTournamentFixture();
    respond({ items: [tournament] });
    expect(await listPublishedTournaments()).toEqual([tournament]);
  });

  it("supports manual tournaments and fixture ready deadlines", async () => {
    const board = createTournamentBoardFixture({
      tournament: createPublishedTournamentFixture({
        registrationClosesAt: null,
        startsAt: null,
        endsAt: null,
      }),
      fixtures: [
        {
          id: "fixture-id",
          player1: "alice",
          player2: "bob",
          matchId: "match-id",
          status: "pending",
          readyDeadlineAt: "2026-12-01T18:05:00Z",
        },
      ],
    });
    respond(board);
    expect(await getTournamentBoard("tournament-id")).toEqual(board);
  });

  it.each(["invalid", "2026-12-01T18:00:00", 123])(
    "rejects an invalid API timestamp: %s",
    async (startsAt) => {
      respond({ items: [{ ...createPublishedTournamentFixture(), startsAt }] });
      await expect(listPublishedTournaments()).rejects.toThrow("Invalid tournament list");
    },
  );

  it("sends all three schedule timestamps with the task and displayed version", async () => {
    const fetchMock = respond({ ok: true });
    const schedule = {
      registrationClosesAt: "2026-12-01T18:00:00Z",
      startsAt: "2026-12-01T18:00:00Z",
      endsAt: "2026-12-01T19:00:00Z",
    };
    await changeTournamentStatus("id/1", "published", 7, "mirror-log", schedule);
    const [url, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/organizer\/tournaments\/id%2F1\/status$/);
    expect(JSON.parse(request.body as string)).toEqual({
      status: "published",
      expectedConfigVersion: 7,
      taskSlug: "mirror-log",
      ...schedule,
    });
  });

  it("omits all schedule timestamps for the manual format", async () => {
    const fetchMock = respond({ ok: true });
    await changeTournamentStatus("id", "published", 3, "mirror-log");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      status: "published",
      expectedConfigVersion: 3,
      taskSlug: "mirror-log",
    });
  });

  it("requests the signed-in player's history with a limit and encoded cursor", async () => {
    const item = createTournamentParticipationFixture();
    const fetchMock = respond({ items: [item], nextCursor: "next-page" });
    const controller = new AbortController();
    expect(await getTournamentHistory("cursor+/?=", controller.signal)).toEqual({
      items: [item],
      nextCursor: "next-page",
    });
    const [url, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new URL(url).searchParams.get("limit")).toBe("20");
    expect(new URL(url).searchParams.get("cursor")).toBe("cursor+/?=");
    expect(request.credentials).toBe("include");
  });

  it("accepts legacy history entries without join or completion timestamps", async () => {
    const item = createTournamentParticipationFixture();
    delete item.joinedAt;
    delete item.completedAt;
    respond({ items: [item] });
    expect((await getTournamentHistory()).items).toEqual([item]);
  });

  it.each([{ points: -1 }, { joinedAt: "unknown" }, { startsAt: "no date" }])(
    "rejects malformed history: %j",
    async (invalid) => {
      respond({ items: [{ ...createTournamentParticipationFixture(), ...invalid }] });
      await expect(getTournamentHistory()).rejects.toThrow("Invalid tournament history");
    },
  );
});
