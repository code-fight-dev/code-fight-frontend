import { isRecord, managementRequest } from "@/shared/api/management";
import { isTournamentBracket, type TournamentBracket } from "../model/bracket";

export type TournamentStatus = "published" | "running" | "completed";
export type TournamentFormat =
  | "round_robin"
  | "shared_problem_set"
  | "single_elimination";

export type ContestProblem = {
  taskId: string;
  slug: string;
  title: string;
  difficulty: string;
  position: number;
};

export type TournamentSchedule = {
  registrationClosesAt: string | null;
  startsAt: string | null;
  endsAt: string | null;
};

export type ScheduledTournamentInput = {
  [Field in keyof TournamentSchedule]: string;
};

export type PublishedTournament = TournamentSchedule & {
  id: string;
  slug: string;
  title: string;
  description: string;
  status: TournamentStatus;
  format?: string;
  ownerId: string;
  configVersion: number;
  completedAt: string | null;
};

export type ContestRatingResult = {
  contestRatingBefore?: number | null;
  contestRatingAfter?: number | null;
};

export type TournamentStanding = ContestRatingResult & {
  userId: string;
  username: string;
  played: number;
  wins: number;
  draws: number;
  points: number;
  rank?: number | null;
  solved?: number | null;
  penaltySeconds?: number | null;
  judgedSubmissions?: number | null;
};

export type TournamentFixture = {
  id: string;
  player1: string;
  player2: string;
  matchId: string | null;
  status: string;
  readyDeadlineAt: string | null;
};

export type TournamentBoard = {
  tournament: PublishedTournament;
  standings: TournamentStanding[];
  fixtures: TournamentFixture[];
  problems?: ContestProblem[];
  bracket?: TournamentBracket;
};

export type TournamentParticipation = TournamentSchedule &
  ContestRatingResult & {
    tournamentId: string;
    slug: string;
    title: string;
    status: TournamentStatus;
    format?: string;
    joinedAt?: string | null;
    completedAt?: string | null;
    played: number;
    wins: number;
    draws: number;
    points: number;
    rank?: number | null;
    solved?: number | null;
    penaltySeconds?: number | null;
  };

export type TournamentHistoryPage = {
  items: TournamentParticipation[];
  nextCursor?: string;
};

function isTimestamp(value: unknown) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    Number.isFinite(Date.parse(value))
  );
}

function isSchedule(value: Record<string, unknown>) {
  return [value.registrationClosesAt, value.startsAt, value.endsAt].every(
    (timestamp) => timestamp === null || isTimestamp(timestamp),
  );
}

function isStatus(value: unknown): value is TournamentStatus {
  return value === "published" || value === "running" || value === "completed";
}

function isTournament(value: unknown): value is PublishedTournament {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.slug === "string" &&
    typeof value.title === "string" &&
    typeof value.description === "string" &&
    typeof value.ownerId === "string" &&
    typeof value.configVersion === "number" &&
    isStatus(value.status) &&
    (value.format === undefined || typeof value.format === "string") &&
    isSchedule(value) &&
    (value.completedAt === null || isTimestamp(value.completedAt))
  );
}

function isStanding(value: unknown): value is TournamentStanding {
  return (
    isRecord(value) &&
    typeof value.userId === "string" &&
    typeof value.username === "string" &&
    typeof value.played === "number" &&
    typeof value.wins === "number" &&
    typeof value.draws === "number" &&
    typeof value.points === "number" &&
    isContestResult(value)
  );
}

function isContestResult(value: Record<string, unknown>) {
  return (
    [value.contestRatingBefore, value.contestRatingAfter].every(
      (rating) =>
        rating == null || (typeof rating === "number" && Number.isSafeInteger(rating)),
    ) &&
    [value.solved, value.penaltySeconds, value.judgedSubmissions].every(
      (count) => count == null || isCount(count),
    ) &&
    (value.rank == null ||
      (typeof value.rank === "number" &&
        Number.isSafeInteger(value.rank) &&
        value.rank > 0))
  );
}

function isFixture(value: unknown): value is TournamentFixture {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.player1 === "string" &&
    typeof value.player2 === "string" &&
    typeof value.status === "string" &&
    (value.readyDeadlineAt === null || isTimestamp(value.readyDeadlineAt)) &&
    (value.matchId === null || typeof value.matchId === "string")
  );
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isProblem(value: unknown): value is ContestProblem {
  return (
    isRecord(value) &&
    [value.taskId, value.slug, value.title, value.difficulty].every(
      (field) => typeof field === "string",
    ) &&
    isCount(value.position) &&
    value.position > 0
  );
}

function isParticipation(value: unknown): value is TournamentParticipation {
  return (
    isRecord(value) &&
    typeof value.tournamentId === "string" &&
    typeof value.slug === "string" &&
    typeof value.title === "string" &&
    isStatus(value.status) &&
    (value.format === undefined || typeof value.format === "string") &&
    isSchedule(value) &&
    isContestResult(value) &&
    (value.joinedAt == null || isTimestamp(value.joinedAt)) &&
    (value.completedAt == null || isTimestamp(value.completedAt)) &&
    [value.played, value.wins, value.draws, value.points].every(
      (count) => typeof count === "number" && Number.isSafeInteger(count) && count >= 0,
    )
  );
}

export async function getTournamentHistory(
  cursor?: string,
  signal?: AbortSignal,
): Promise<TournamentHistoryPage> {
  const query = new URLSearchParams({ limit: "20" });
  if (cursor) query.set("cursor", cursor);
  const body = await managementRequest(`/tournaments/history?${query}`, { signal });
  if (
    !isRecord(body) ||
    !Array.isArray(body.items) ||
    !body.items.every(isParticipation) ||
    (body.nextCursor !== undefined && typeof body.nextCursor !== "string")
  )
    throw new Error("Invalid tournament history");
  return { items: body.items, nextCursor: body.nextCursor };
}

export async function listPublishedTournaments(signal?: AbortSignal) {
  const body = await managementRequest("/tournaments", { signal });
  if (!isRecord(body) || !Array.isArray(body.items) || !body.items.every(isTournament)) {
    throw new Error("Invalid tournament list");
  }
  return body.items as PublishedTournament[];
}

export async function getTournamentBoard(
  id: string,
  signal?: AbortSignal,
): Promise<TournamentBoard> {
  const body = await managementRequest("/tournaments/" + encodeURIComponent(id), {
    signal,
  });
  if (
    !isRecord(body) ||
    !isTournament(body.tournament) ||
    !Array.isArray(body.standings) ||
    !body.standings.every(isStanding) ||
    !Array.isArray(body.fixtures) ||
    !body.fixtures.every(isFixture) ||
    (body.bracket !== undefined && !isTournamentBracket(body.bracket)) ||
    (body.tournament.format === "single_elimination" &&
      !isTournamentBracket(body.bracket)) ||
    (body.problems !== undefined &&
      (!Array.isArray(body.problems) || !body.problems.every(isProblem))) ||
    (body.tournament.format === "shared_problem_set" &&
      (!Array.isArray(body.problems) ||
        !body.standings.every(
          (entry) =>
            entry.rank != null &&
            isCount(entry.solved) &&
            isCount(entry.penaltySeconds) &&
            isCount(entry.judgedSubmissions),
        )))
  ) {
    throw new Error("Invalid tournament results");
  }
  return {
    tournament: body.tournament,
    standings: body.standings,
    fixtures: body.fixtures,
    ...(body.bracket !== undefined ? { bracket: body.bracket as TournamentBracket } : {}),
    ...(body.problems !== undefined
      ? { problems: body.problems as ContestProblem[] }
      : {}),
  };
}

export function joinTournament(id: string, signal?: AbortSignal) {
  return managementRequest("/tournaments/" + encodeURIComponent(id) + "/join", {
    method: "POST",
    signal,
  });
}

export function changeTournamentStatus(
  id: string,
  status: TournamentStatus,
  expectedConfigVersion: number,
  taskSlug?: string,
  schedule?: ScheduledTournamentInput,
) {
  return managementRequest(
    "/organizer/tournaments/" + encodeURIComponent(id) + "/status",
    {
      method: "POST",
      body: { status, expectedConfigVersion, taskSlug, ...schedule },
    },
  );
}

export function scheduleTournamentMatch(id: string, fixtureId: string) {
  return managementRequest(
    "/organizer/tournaments/" +
      encodeURIComponent(id) +
      "/fixtures/" +
      encodeURIComponent(fixtureId),
    { method: "POST" },
  );
}

export function publishSharedProblemSet(
  id: string,
  expectedConfigVersion: number,
  taskSlugs: string[],
  schedule: ScheduledTournamentInput,
) {
  return managementRequest(`/organizer/tournaments/${encodeURIComponent(id)}/status`, {
    method: "POST",
    body: {
      status: "published",
      format: "shared_problem_set",
      expectedConfigVersion,
      taskSlugs,
      ...schedule,
    },
  });
}

export function publishSingleElimination(
  id: string,
  expectedConfigVersion: number,
  taskSlug: string,
  schedule: ScheduledTournamentInput,
) {
  return managementRequest(`/organizer/tournaments/${encodeURIComponent(id)}/status`, {
    method: "POST",
    body: {
      status: "published",
      format: "single_elimination",
      expectedConfigVersion,
      taskSlug,
      ...schedule,
    },
  });
}
