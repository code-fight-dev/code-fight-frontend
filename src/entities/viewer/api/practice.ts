import { isRecord, ManagementError, managementRequest } from "@/shared/api/management";
import { isPracticeSubmissionPage, isPracticeSummary } from "../model/practice";

function assertPracticeOwner(body: unknown, profileId: string) {
  if (!profileId || !isRecord(body) || body.ownerId !== profileId) {
    throw new ManagementError("Practice account changed", 403);
  }
}

export async function getPracticeSummary(profileId: string, signal?: AbortSignal) {
  const body = await managementRequest("/practice/summary", { signal });
  assertPracticeOwner(body, profileId);
  if (!isPracticeSummary(body)) throw new Error("Invalid practice summary response");
  return body;
}

export async function getPracticeSubmissions(
  profileId: string,
  cursor?: string,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ limit: "20" });
  if (cursor) query.set("cursor", cursor);
  const body = await managementRequest(`/practice/submissions?${query}`, { signal });
  assertPracticeOwner(body, profileId);
  if (!isPracticeSubmissionPage(body))
    throw new Error("Invalid practice submissions response");
  return body;
}
