import type { Viewer } from "../../src/entities/viewer";
import type { TournamentBoard } from "../../src/entities/tournament";
import type { TaskSubmission } from "../../src/entities/challenge";
import { createChallengeFixture } from "../../src/test/fixtures/challenge";
import {
  createSharedContestFixture,
  createTournamentStandingFixture,
  createTournamentScenarios,
} from "../../src/test/fixtures/tournament";
import {
  completedReviewBoard,
  reviewBoard,
  reviewHistory,
} from "./single-elimination-review";

export function tournamentPolishFixtures(viewer: Pick<Viewer, "id" | "username">) {
  const shared = createSharedContestFixture();
  shared.tournament = {
    ...reviewBoard(8).tournament,
    id: "shared-cup",
    title: "Weekly Algorithms · Winter Series",
    format: "shared_problem_set",
    description:
      "Two problems. One shared scoreboard. Solve at your own pace before the deadline.",
  };
  shared.standings[0] = {
    ...shared.standings[0],
    userId: viewer.id,
    username: viewer.username,
    rank: 2,
    penaltySeconds: 1260,
    judgedSubmissions: 2,
  };
  shared.standings.unshift(
    createTournamentStandingFixture({
      userId: "bob-id",
      username: "bob",
      rank: 1,
      solved: 2,
      penaltySeconds: 900,
      judgedSubmissions: 4,
    }),
  );
  const upcoming = reviewBoard(8);
  upcoming.tournament = {
    ...upcoming.tournament,
    id: "upcoming-cup",
    title: "Winter Code Cup · Open Registration",
    status: "published",
    registrationClosesAt: "2026-12-06T16:55:00Z",
    startsAt: "2026-12-06T17:00:00Z",
    endsAt: "2026-12-06T20:00:00Z",
  };
  upcoming.bracket!.slots = [];
  upcoming.fixtures = [];
  upcoming.standings = [];
  const bracket = reviewBoard(16);
  const completed = completedReviewBoard();
  completed.tournament = {
    ...completed.tournament,
    id: "completed-cup",
    title: "Autumn Invitational · Final Results",
    registrationClosesAt: "2026-12-04T16:55:00Z",
    startsAt: "2026-12-04T17:00:00Z",
    endsAt: "2026-12-04T20:00:00Z",
    completedAt: "2026-12-04T19:24:18Z",
  };
  const roundRobin = createTournamentScenarios().readyDeadlineElapsed;
  roundRobin.tournament = {
    ...roundRobin.tournament,
    id: "round-robin-cup",
    title: "Community Duel League",
    format: "round_robin",
    registrationClosesAt: shared.tournament.registrationClosesAt,
    startsAt: shared.tournament.startsAt,
    endsAt: shared.tournament.endsAt,
  };
  roundRobin.standings = [...shared.standings].reverse().map((entry, index) => ({
    ...entry,
    rank: index + 1,
    played: 1,
    wins: index === 0 ? 1 : 0,
    draws: 0,
    points: index === 0 ? 3 : 0,
  }));
  roundRobin.fixtures[0] = {
    ...roundRobin.fixtures[0],
    player1: viewer.username,
    status: "finished",
  };
  const boards: Record<string, TournamentBoard> = {
    "shared-cup": shared,
    "upcoming-cup": upcoming,
    "tournament-id": bracket,
    "completed-cup": completed,
    "round-robin-cup": roundRobin,
  };
  for (const board of [bracket, completed]) {
    board.standings.forEach((entry) => {
      if (entry.userId === "player-1") {
        entry.userId = viewer.id;
        entry.username = viewer.username;
      }
    });
    board.bracket!.slots.forEach((slot) => {
      if (slot.player1Id === "player-1") {
        slot.player1Id = viewer.id;
        slot.player1 = viewer.username;
      }
      if (slot.player2Id === "player-1") {
        slot.player2Id = viewer.id;
        slot.player2 = viewer.username;
      }
      if (slot.winnerId === "player-1") slot.winnerId = viewer.id;
    });
    if (board.bracket!.championId === "player-1") board.bracket!.championId = viewer.id;
  }
  const submissions: TaskSubmission[] = [
    {
      id: "polish-accepted",
      tournamentId: "shared-cup",
      taskId: "task-1",
      userId: viewer.id,
      language: "javascript",
      languageVersion: "node24",
      sourceCode:
        'function Solve(log) {\n  const value = String(log).toLowerCase().replace(/[^a-z0-9]/g, "");\n  return value === [...value].reverse().join("");\n}',
      status: "finished",
      verdict: "accepted",
      passedTests: 8,
      totalTests: 8,
      runTimeMs: 16,
      peakMemoryKb: 18432,
      score: 100,
      createdAt: "2026-12-05T17:01:00Z",
      updatedAt: "2026-12-05T17:01:02Z",
      testResults: [],
    },
    {
      id: "polish-wrong",
      tournamentId: "shared-cup",
      taskId: "task-1",
      userId: viewer.id,
      language: "python",
      languageVersion: "3.12",
      sourceCode: "def Solve(log):\n    return False",
      status: "finished",
      verdict: "wrong_answer",
      passedTests: 3,
      totalTests: 8,
      runTimeMs: 23,
      peakMemoryKb: 9216,
      score: 0,
      createdAt: "2026-12-05T17:00:20Z",
      updatedAt: "2026-12-05T17:00:22Z",
      testResults: [],
    },
  ];
  const challenge = createChallengeFixture({
    taskId: "task-1",
    slug: "mirror-log",
    title: "Mirror Log",
    difficulty: "Easy",
    summary: "Detect whether a log entry reads the same forwards and backwards.",
    description: [
      "Given a log entry, return true if it is a palindrome after converting letters to lowercase and removing non-alphanumeric characters.",
    ],
    supportedLanguages: ["javascript", "python"],
    languageVersions: { javascript: "node24", python: "3.12" },
    starterCodeByLanguage: {
      javascript: "function Solve(log) {\n  // Write your solution here\n}",
      python: "def Solve(log):\n    pass",
    },
    constraints: ["1 ≤ log.length ≤ 10,000"],
    submissionHistory: submissions,
  });
  return {
    boards,
    catalog: Object.values(boards).map((board) => board.tournament),
    challenge,
    submissions,
    history: {
      items: [
        {
          ...reviewHistory,
          ...completed.tournament,
          ...completed.standings.find((entry) => entry.userId === viewer.id),
          tournamentId: completed.tournament.id,
          joinedAt: "2026-12-04T16:30:00Z",
        },
        {
          ...reviewHistory,
          ...shared.tournament,
          tournamentId: shared.tournament.id,
          rank: 2,
          solved: 1,
          penaltySeconds: 1260,
          joinedAt: "2026-12-05T16:30:00Z",
          completedAt: null,
          contestRatingBefore: null,
          contestRatingAfter: null,
        },
      ],
    },
  };
}
