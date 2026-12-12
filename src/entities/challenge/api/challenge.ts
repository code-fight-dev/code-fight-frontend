import { API_BASE_URL } from "@/shared/config/api";
import { ManagementError } from "@/shared/api/management";
import { withRequestDeadline } from "@/shared/api/requestDeadline";
import {
  parseChallengeFromTaskPayload,
  readChallengeErrorMessage,
} from "../model/parsers/challenge";

type ChallengeResponseBody = {
  task?: unknown;
  error?: string;
};

export async function getChallengeByTaskId(
  taskId: string,
  signal?: AbortSignal,
  tournamentId?: string,
) {
  const normalizedTaskID = taskId.trim();
  if (!normalizedTaskID) {
    throw new Error("Task id is required");
  }

  const query = tournamentId ? `?${new URLSearchParams({ tournamentId })}` : "";
  return withRequestDeadline(async (requestSignal) => {
    const response = await fetch(
      `${API_BASE_URL}/api/tasks/id/${encodeURIComponent(normalizedTaskID)}${query}`,
      {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        signal: requestSignal,
      },
    );

    if (response.status === 404) {
      return null;
    }

    const body = (await response
      .json()
      .catch(() => null)) as ChallengeResponseBody | null;
    requestSignal.throwIfAborted();

    if (!response.ok) {
      throw new ManagementError(
        readChallengeErrorMessage(body, "Failed to fetch challenge"),
        response.status,
        undefined,
        response.headers.get("X-Request-ID") ?? undefined,
      );
    }

    const challenge = parseChallengeFromTaskPayload(body?.task);
    if (!challenge || challenge.supportedLanguages.length === 0) {
      return null;
    }

    return challenge;
  }, signal);
}
