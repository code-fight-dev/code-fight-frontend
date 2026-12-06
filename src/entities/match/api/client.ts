import { API_BASE_URL } from "@/shared/config/api";
import {
  parseCurrentMatchResponse,
  parseMatchFromSnakeCase,
  parseMatchReplayFromSnakeCase,
  parseMatchSubmissionFromSnakeCase,
  parseQueueResultFromSnakeCase,
} from "../model/parsers";
import type { Match, MatchReplay, MatchSubmission, QueueResult } from "../model/types";
import { requestNoContent, requestParsed } from "./lib/http";
import { requireNormalizedId } from "./lib/params";
import { getReplayRecording } from "./replayCapture";
import { isRecord, managementRequest } from "@/shared/api/management";

export type JoinQueueInput = {
  taskMode: "normal" | "hard";
  isRated: boolean;
  ratingMode?: "global";
};

export type CreateMatchSubmissionPayload = {
  replay?: { action_id: string; t_ms: number };
  language: string;
  languageVersion: string;
  sourceCode: string;
};

export async function joinQueue(input: JoinQueueInput): Promise<QueueResult> {
  return requestParsed({
    input: `${API_BASE_URL}/api/matches/queue`,
    init: {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        rating_mode: input.ratingMode ?? "global",
        task_mode: input.taskMode,
        is_rated: input.isRated,
      }),
    },
    fallbackMessage: "Failed to join matchmaking queue",
    parser: parseQueueResultFromSnakeCase,
    invalidMessage: "Invalid queue response",
  });
}

export async function leaveQueue() {
  return requestNoContent({
    input: `${API_BASE_URL}/api/matches/queue`,
    init: {
      method: "DELETE",
      credentials: "include",
    },
    fallbackMessage: "Failed to leave matchmaking queue",
  });
}

export async function getCurrentMatch(signal?: AbortSignal): Promise<{
  match: Match | null;
}> {
  return requestParsed({
    input: `${API_BASE_URL}/api/matches/current`,
    init: {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      signal,
    },
    fallbackMessage: "Failed to fetch current match",
    parser: parseCurrentMatchResponse,
    invalidMessage: "Invalid current match response",
  });
}

export async function getMatch(matchId: string, signal?: AbortSignal): Promise<Match> {
  const normalizedMatchID = requireNormalizedId(matchId, "Match id");

  return requestParsed({
    input: `${API_BASE_URL}/api/matches/${encodeURIComponent(normalizedMatchID)}`,
    init: {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      signal,
    },
    fallbackMessage: "Failed to fetch match",
    parser: parseMatchFromSnakeCase,
    invalidMessage: "Invalid match response",
  });
}

export async function startMatch(matchId: string): Promise<Match> {
  const normalizedMatchID = requireNormalizedId(matchId, "Match id");

  return requestParsed({
    input: `${API_BASE_URL}/api/matches/${encodeURIComponent(normalizedMatchID)}/start`,
    init: {
      method: "POST",
      credentials: "include",
    },
    fallbackMessage: "Failed to accept match",
    parser: parseMatchFromSnakeCase,
    invalidMessage: "Invalid match response",
  });
}

export async function surrenderMatch(matchId: string): Promise<void> {
  const normalizedMatchID = requireNormalizedId(matchId, "Match id");

  return requestNoContent({
    input: `${API_BASE_URL}/api/matches/${encodeURIComponent(normalizedMatchID)}/surrender`,
    init: {
      method: "POST",
      credentials: "include",
    },
    fallbackMessage: "Failed to surrender match",
  });
}

export async function createMatchSubmission(
  matchId: string,
  payload: CreateMatchSubmissionPayload,
): Promise<MatchSubmission> {
  const normalizedMatchID = requireNormalizedId(matchId, "Match id");

  return requestParsed({
    input: `${API_BASE_URL}/api/matches/${encodeURIComponent(normalizedMatchID)}/submissions`,
    init: {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        language: payload.language,
        language_version: payload.languageVersion,
        source_code: payload.sourceCode,
        ...(payload.replay ? { replay: payload.replay } : {}),
      }),
    },
    fallbackMessage: "Failed to submit match solution",
    parser: parseMatchSubmissionFromSnakeCase,
    invalidMessage: "Invalid submission response",
  });
}

export async function getMatchReplay(
  matchId: string,
  signal?: AbortSignal,
): Promise<MatchReplay> {
  const normalizedMatchID = requireNormalizedId(matchId, "Match id");

  const replay = await requestParsed({
    input: `${API_BASE_URL}/api/matches/${encodeURIComponent(normalizedMatchID)}/replay`,
    init: {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      signal,
    },
    fallbackMessage: "Failed to fetch match replay",
    parser: parseMatchReplayFromSnakeCase,
    invalidMessage: "Invalid match replay response",
  });
  if (replay.recordingVersion !== 2) return replay;
  const path = `/matches/${encodeURIComponent(normalizedMatchID)}/replay/tracks`;
  const tracks = await managementRequest(path, { signal });
  if (!isRecord(tracks) || !Array.isArray(tracks.items))
    throw new Error("Invalid replay tracks");
  replay.timeline.tracks = [];
  for (const track of tracks.items) {
    if (!isRecord(track) || typeof track.user_id !== "string")
      throw new Error("Invalid replay player");
    const recording = await getReplayRecording(
      `${path}/${encodeURIComponent(track.user_id)}`,
      signal,
    );
    replay.timeline.tracks.push(recording.track);
    replay.timeline.events = replay.timeline.events
      .filter((event) => event.userId !== recording.track.userId)
      .concat(recording.timeline.events);
    replay.timeline.snapshots = replay.timeline.snapshots
      .filter((snapshot) => snapshot.userId !== recording.track.userId)
      .concat(recording.timeline.snapshots);
  }
  return replay;
}
