import { createServer } from "node:http";
import { createChallengeFixture } from "../../src/test/fixtures/challenge";
import { createViewerFixture } from "../../src/test/fixtures/viewer";
import {
  createSingleEliminationFixture,
  createTournamentDraftFixture,
  createTournamentParticipationFixture,
} from "../../src/test/fixtures/tournament";
import type { TournamentBoard } from "../../src/entities/tournament";

const usernames = [
  "alex_kuznetsov",
  "maria_ivanova",
  "alexandra_algorithm_researcher",
  "dmitry_sokolov",
  "sophia_dynamic_programming",
  "nikita_volkov",
  "elena_codes",
  "konstantin_distributed_systems",
  "anna_lebedeva",
  "maxim_orlov",
  "olga_novikova",
  "sergey_petrov",
  "kate_frontend",
  "artem_belov",
  "irina_async",
  "vladimir_competitive_programmer",
];

export const reviewOrganizer = createViewerFixture("owner-id", {
  username: "mikhail_organizer",
  role: "organizer",
});
export const reviewParticipant = createViewerFixture("player-1", {
  username: usernames[0],
});
export const reviewDraft = createTournamentDraftFixture({
  title: "Winter Code Cup",
  slug: "winter-code-cup",
  description: "Single-elimination duels. One challenge, one champion.",
});
export const reviewTask = createChallengeFixture({
  slug: "mirror-log",
  title: "Mirror Log",
  difficulty: "Easy",
});

export function reviewBoard(players: number): TournamentBoard {
  const board = createSingleEliminationFixture(players);
  board.tournament = {
    ...board.tournament,
    title: "Winter Code Cup",
    slug: "winter-code-cup",
    description: "Single-elimination duels. One challenge, one champion.",
    registrationClosesAt: "2026-12-05T16:55:00Z",
    startsAt: "2026-12-05T17:00:00Z",
    endsAt: "2026-12-05T20:00:00Z",
  };
  const names = new Map(
    board.standings.map((entry, index) => [entry.userId, usernames[index]]),
  );
  board.standings.forEach((entry) => {
    entry.username = names.get(entry.userId)!;
  });
  board.bracket!.slots.forEach((slot) => {
    slot.player1 = slot.player1Id ? names.get(slot.player1Id)! : null;
    slot.player2 = slot.player2Id ? names.get(slot.player2Id)! : null;
  });
  board.fixtures.forEach((fixture) => {
    const slot = board.bracket!.slots.find((item) => item.fixtureId === fixture.id)!;
    fixture.player1 = slot.player1!;
    fixture.player2 = slot.player2!;
  });
  return board;
}

export function setReviewMatch(
  board: TournamentBoard,
  slotId: string,
  status: "ready" | "pending" | "running" | "replay_required",
  previousStatus = "finished",
) {
  const slot = board.bracket!.slots.find((item) => item.id === slotId)!;
  slot.status = status;
  slot.matchId = status === "ready" ? null : `match-${slotId}`;
  const fixture = board.fixtures.find((item) => item.id === slot.fixtureId)!;
  fixture.matchId = slot.matchId;
  fixture.status =
    status === "ready"
      ? "unscheduled"
      : status === "replay_required"
        ? previousStatus
        : status;
  fixture.readyDeadlineAt = status === "pending" ? "2026-12-05T17:05:00Z" : null;
}

export function completedReviewBoard(champion = true) {
  const board = reviewBoard(8);
  board.tournament.status = "completed";
  board.tournament.completedAt = champion
    ? "2026-12-05T19:24:18Z"
    : "2026-12-05T20:00:02Z";
  const slots = board.bracket!.slots;
  for (const slot of slots) {
    const incoming = slots.filter((item) => item.nextSlotId === slot.id);
    for (const source of incoming) {
      const player = board.standings.find((entry) => entry.userId === source.winnerId);
      if (source.nextSlotSide === 1) {
        slot.player1Id = player?.userId ?? null;
        slot.player1 = player?.username ?? null;
      } else {
        slot.player2Id = player?.userId ?? null;
        slot.player2 = player?.username ?? null;
      }
    }
    const closed = !champion && slot.nextSlotId === null;
    slot.winnerId = closed ? null : slot.player1Id;
    slot.status = closed ? "closed" : "finished";
    slot.fixtureId ??= `fixture-${slot.round}-${slot.position}`;
    slot.matchId = `match-${slot.id}`;
  }
  board.bracket!.championId = champion ? slots.at(-1)!.winnerId : null;
  board.fixtures = slots.map((slot) => ({
    id: slot.fixtureId!,
    player1: slot.player1!,
    player2: slot.player2!,
    status: slot.status === "closed" ? "cancelled" : "finished",
    matchId: slot.matchId,
    readyDeadlineAt: null,
  }));
  const ranks = [1, 3, 2, 3, 5, 5, 5, 5];
  board.standings.forEach((entry, index) => {
    entry.rank = ranks[index];
    entry.played = [3, 2, 3, 2, 1, 1, 1, 1][index];
    entry.wins = [3, 1, 2, 1, 0, 0, 0, 0][index];
    entry.points = entry.wins * 3;
    entry.contestRatingBefore = champion ? 1400 + index * 12 : null;
    entry.contestRatingAfter = champion
      ? entry.contestRatingBefore! + (index === 0 ? 24 : index === 2 ? 12 : -6)
      : null;
  });
  board.standings.sort((first, second) => first.rank! - second.rank!);
  return board;
}

export const reviewHistory = createTournamentParticipationFixture({
  tournamentId: "autumn-2026",
  title: "Autumn Code Cup",
  slug: "autumn-code-cup",
  format: "single_elimination",
  rank: 2,
  played: 3,
  wins: 2,
  draws: 0,
  points: 6,
  contestRatingBefore: 1420,
  contestRatingAfter: 1432,
});

// Test-only HTTP fixture server also serves SSR requests for the real organizer page.
export async function startReviewApi(port = 18091) {
  const server = createServer((request, response) => {
    response.setHeader(
      "Access-Control-Allow-Origin",
      request.headers.origin ?? "http://127.0.0.1:3107",
    );
    response.setHeader("Access-Control-Allow-Credentials", "true");
    response.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (request.method === "OPTIONS") {
      response.writeHead(204).end();
      return;
    }
    const path = new URL(request.url!, "http://127.0.0.1").pathname;
    const role = /review-role=(organizer|participant)/.exec(
      request.headers.cookie ?? "",
    )?.[1];
    let status = 200;
    let body: unknown;
    if (path === "/auth/me") {
      status = role ? 200 : 401;
      body = role
        ? { user: role === "organizer" ? reviewOrganizer : reviewParticipant }
        : { error: "unauthorized" };
    } else if (path === "/api/tasks") body = { items: [reviewTask] };
    else if (path === "/api/organizer/tournaments") body = { items: [reviewDraft] };
    else if (path === `/api/organizer/tournaments/${reviewDraft.id}`)
      body = { tournament: reviewDraft };
    else if (path === "/api/tournaments/history") body = { items: [reviewHistory] };
    else if (path === "/api/tournaments") body = { items: [reviewBoard(8).tournament] };
    else if (path === "/api/notifications")
      body = { items: [], unread: 0, nextCursor: null };
    else if (path === "/api/events") {
      response.writeHead(200, { "Content-Type": "text/event-stream" });
      response.write(": ready\n\n");
      request.on("close", () => response.end());
      return;
    } else {
      status = 404;
      body = { error: "Review fixture endpoint not found" };
    }
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return server;
}
