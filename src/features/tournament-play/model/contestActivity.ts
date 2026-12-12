import type { TaskSubmissionSummary } from "@/entities/challenge";

export const CONTEST_TASK_BATCH_SIZE = 4;

export type ContestProblemActivity = {
  solved: boolean;
  attempted: boolean;
  pending: boolean;
};

export function getContestProblemActivity(
  history: TaskSubmissionSummary[],
  tournamentId: string,
): ContestProblemActivity {
  const contest = history.filter(
    (item) => item.tournamentId === tournamentId && !item.matchId,
  );
  return {
    solved: contest.some((item) => item.verdict === "accepted"),
    attempted: contest.length > 0,
    pending: contest.some(
      (item) => item.status !== "finished" && item.status !== "failed",
    ),
  };
}
