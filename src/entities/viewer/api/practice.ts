import { managementRequest } from "@/shared/api/management";
import { isPracticeSubmissionPage, isPracticeSummary } from "../model/practice";

export async function getPracticeSummary(signal?: AbortSignal) {
  const body = await managementRequest("/practice/summary", { signal });
  if (!isPracticeSummary(body)) throw new Error("Invalid practice summary response");
  return body;
}

export async function getPracticeSubmissions(cursor?: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ limit: "20" });
  if (cursor) query.set("cursor", cursor);
  const body = await managementRequest(`/practice/submissions?${query}`, { signal });
  if (!isPracticeSubmissionPage(body))
    throw new Error("Invalid practice submissions response");
  return body;
}
