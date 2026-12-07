import type {
  TournamentDraft,
  PublishedTournament,
  TournamentBoard,
  TournamentParticipation,
  TournamentStanding,
} from "@/entities/tournament";

export function createTournamentDraftFixture(
  overrides: Partial<TournamentDraft> = {},
): TournamentDraft {
  return {
    id: "draft-id",
    title: "Autumn Cup",
    slug: "autumn-cup",
    description: "",
    ownerId: "owner-id",
    createdBy: "owner-id",
    status: "draft",
    configVersion: 1,
    createdAt: "2026-10-04T10:00:00Z",
    updatedAt: "2026-10-04T10:00:00Z",
    ...overrides,
  };
}

export function createTournamentStandingFixture(
  overrides: Partial<TournamentStanding> = {},
): TournamentStanding {
  return {
    userId: "alice-id",
    username: "alice",
    played: 0,
    wins: 0,
    draws: 0,
    points: 0,
    rank: 1,
    contestRatingBefore: null,
    contestRatingAfter: null,
    ...overrides,
  };
}

export function createPublishedTournamentFixture(
  overrides: Partial<PublishedTournament> = {},
): PublishedTournament {
  return {
    id: "tournament-id",
    slug: "autumn-cup",
    title: "Autumn Cup",
    description: "A round-robin tournament.",
    status: "published",
    ownerId: "owner-id",
    configVersion: 2,
    registrationClosesAt: "2026-12-01T17:30:00Z",
    startsAt: "2026-12-01T18:00:00Z",
    endsAt: "2026-12-01T19:00:00Z",
    completedAt: null,
    ...overrides,
  };
}

export function createTournamentBoardFixture(
  overrides: Partial<TournamentBoard> = {},
): TournamentBoard {
  return {
    tournament: createPublishedTournamentFixture(),
    standings: [],
    fixtures: [],
    ...overrides,
  };
}

export function createTournamentParticipationFixture(
  overrides: Partial<TournamentParticipation> = {},
): TournamentParticipation {
  return {
    tournamentId: "tournament-id",
    slug: "autumn-cup",
    title: "Autumn Cup",
    status: "completed",
    registrationClosesAt: "2026-12-01T17:30:00Z",
    startsAt: "2026-12-01T18:00:00Z",
    endsAt: "2026-12-01T19:00:00Z",
    joinedAt: "2026-12-01T17:00:00Z",
    completedAt: "2026-12-01T19:00:01Z",
    played: 3,
    wins: 1,
    draws: 1,
    points: 4,
    contestRatingBefore: null,
    contestRatingAfter: null,
    ...overrides,
  };
}

export function createTournamentScenarios() {
  const upcoming = createTournamentBoardFixture();
  const registrationClosed = createTournamentBoardFixture({
    tournament: createPublishedTournamentFixture({
      registrationClosesAt: "2026-12-01T17:00:00Z",
    }),
  });
  const readyDeadlineElapsed = createTournamentBoardFixture({
    tournament: createPublishedTournamentFixture({ status: "running", configVersion: 3 }),
    fixtures: [
      {
        id: "fixture-id",
        player1: "alice",
        player2: "bob",
        matchId: "match-id",
        status: "cancelled",
        readyDeadlineAt: "2026-12-01T18:05:00Z",
      },
    ],
  });
  const completed = createTournamentBoardFixture({
    ...readyDeadlineElapsed,
    tournament: createPublishedTournamentFixture({
      status: "completed",
      configVersion: 4,
      completedAt: "2026-12-01T19:00:01Z",
    }),
  });
  return { upcoming, registrationClosed, readyDeadlineElapsed, completed };
}

export function createSharedContestFixture(
  overrides: Partial<TournamentBoard> = {},
): TournamentBoard {
  return createTournamentBoardFixture({
    tournament: createPublishedTournamentFixture({
      format: "shared_problem_set",
      status: "running",
    }),
    fixtures: [],
    problems: [
      {
        taskId: "task-1",
        slug: "mirror-log",
        title: "Mirror Log",
        difficulty: "easy",
        position: 1,
      },
      {
        taskId: "task-2",
        slug: "signal-stabilizer",
        title: "Signal Stabilizer",
        difficulty: "medium",
        position: 2,
      },
    ],
    standings: [
      createTournamentStandingFixture({
        userId: "viewer-1",
        username: "alice",
        rank: 3,
        solved: 1,
        penaltySeconds: 1247,
        judgedSubmissions: 3,
      }),
    ],
    ...overrides,
  });
}
