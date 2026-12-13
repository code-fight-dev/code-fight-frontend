import { parseTaskSubmissionFromCamelCase } from "../model/parsers/execution";
import type { TaskSubmission } from "../model/types";
import { isRecord, ManagementError, managementRequest } from "@/shared/api/management";

// Task detail is the existing owner-scoped source endpoint. GET /submissions/:id omits source.
export async function getOwnContestSolution(
  tournamentId: string,
  taskId: string,
  submissionId: string,
  ownerId: string,
  signal?: AbortSignal,
): Promise<TaskSubmission> {
  const body = await managementRequest(`/tasks/id/${encodeURIComponent(taskId)}`, {
    signal,
  });
  if (
    !isRecord(body) ||
    !isRecord(body.task) ||
    !Array.isArray(body.task.submissionHistory)
  )
    throw new Error("Invalid solution history");
  const candidate = body.task.submissionHistory.find(
    (item: unknown) =>
      isRecord(item) &&
      item.id === submissionId &&
      item.taskId === taskId &&
      item.userId === ownerId &&
      item.tournamentId === tournamentId &&
      !item.matchId,
  );
  const solution = parseTaskSubmissionFromCamelCase(candidate);
  if (!solution || !solution.sourceCode)
    throw new ManagementError(
      "This solution's source is not available in your recent contest history.",
      404,
    );
  return solution;
}
