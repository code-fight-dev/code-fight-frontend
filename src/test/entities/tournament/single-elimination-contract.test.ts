import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getTournamentBoard,
  getTournamentHistory,
  publishSingleElimination,
} from "@/entities/tournament";
import {
  createSingleEliminationFixture,
  createTournamentParticipationFixture,
} from "@/test/fixtures/tournament";

afterEach(() => vi.unstubAllGlobals());
function respond(body: unknown) {
  const fetch = vi.fn().mockResolvedValue(Response.json(body));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
describe("single-elimination API contract", () => {
  it("publishes one task, explicit format, version and all UTC schedule fields", async () => {
    // Given
    const fetch = respond({});
    const schedule = {
      registrationClosesAt: "2026-12-03T17:00:00Z",
      startsAt: "2026-12-03T17:00:00Z",
      endsAt: "2026-12-03T19:00:00Z",
    };

    // When
    await publishSingleElimination("cup/id", 7, "mirror-log", schedule);

    // Then
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/organizer/tournaments/cup%2Fid/status"),
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      status: "published",
      format: "single_elimination",
      expectedConfigVersion: 7,
      taskSlug: "mirror-log",
      ...schedule,
    });
  });
  it.each([2, 3, 5, 8, 16])(
    "preserves the server bracket for %s participants",
    async (count) => {
      // Given
      const board = createSingleEliminationFixture(count);
      respond(board);

      // When
      const result = await getTournamentBoard("tournament-id");

      // Then
      expect(result).toEqual(board);
    },
  );
  it("accepts an empty bracket before the draw", async () => {
    // Given
    const board = createSingleEliminationFixture(0);
    board.tournament.status = "published";
    respond(board);

    // When
    const result = await getTournamentBoard("id");

    // Then
    expect(result.bracket?.slots).toEqual([]);
  });
  it.each([true, false, undefined])(
    "preserves schedulingOpen=%s and accepts legacy boards without it",
    async (schedulingOpen) => {
      // Given
      const board = createSingleEliminationFixture();
      if (schedulingOpen === undefined) delete board.bracket!.schedulingOpen;
      else board.bracket!.schedulingOpen = schedulingOpen;
      respond(board);

      // When
      const result = await getTournamentBoard("id");

      // Then
      expect(result.bracket?.schedulingOpen).toBe(schedulingOpen);
      expect(result.bracket?.slots).toEqual(board.bracket!.slots);
    },
  );

  it.each(["true", 1, null])(
    "rejects malformed scheduling availability: %s",
    async (schedulingOpen) => {
      // Given
      const board = createSingleEliminationFixture();
      Object.assign(board.bracket!, { schedulingOpen });
      respond(board);

      // When
      const request = getTournamentBoard("id");

      // Then
      await expect(request).rejects.toThrow("Invalid tournament results");
    },
  );
  it.each([
    { round: 0 },
    { round: 5 },
    { position: 0 },
    { position: 1.5 },
    { player1Id: null },
    { winnerId: "unrelated" },
    { matchId: 2 },
    { nextSlotId: "unknown" },
    { nextSlotSide: 0 },
    { nextSlotId: null, nextSlotSide: 1 },
  ])("rejects malformed slot fields: %j", async (invalid) => {
    // Given
    const board = createSingleEliminationFixture();
    Object.assign(board.bracket!.slots[0], invalid);
    respond(board);

    // When
    const request = getTournamentBoard("id");

    // Then
    await expect(request).rejects.toThrow("Invalid tournament results");
  });
  it.each(["missing", "duplicate_id", "duplicate_position", "duplicate_side", "cycle"])(
    "rejects an invalid bracket: %s",
    async (scenario) => {
      // Given
      const board = createSingleEliminationFixture();
      const slots = board.bracket!.slots;
      if (scenario === "missing") delete board.bracket;
      if (scenario === "duplicate_id") slots[1].id = slots[0].id;
      if (scenario === "duplicate_position") slots[1].position = slots[0].position;
      if (scenario === "duplicate_side") slots[1].nextSlotSide = slots[0].nextSlotSide;
      if (scenario === "cycle") slots[0].nextSlotId = slots[0].id;
      respond(board);

      // When
      const request = getTournamentBoard("id");

      // Then
      await expect(request).rejects.toThrow("Invalid tournament results");
    },
  );
  it("retains server ranks and contest rating changes in participation history", async () => {
    // Given
    const item = createTournamentParticipationFixture({
      format: "single_elimination",
      rank: 3,
      contestRatingBefore: 1400,
      contestRatingAfter: 1388,
    });
    respond({ items: [item] });

    // When
    const history = await getTournamentHistory();

    // Then
    expect(history.items).toEqual([item]);
  });
});
