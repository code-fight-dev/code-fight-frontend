import { isRecord, managementRequest } from "@/shared/api/management";
import { parseReplayTimeline } from "../model/parsers/replay";
import type { MatchReplayTimeline } from "../model/types";

export type ReplayCaptureEvent = {
  seq: number;
  t_ms: number;
  event_type:
    | "insert"
    | "delete"
    | "replace"
    | "language_switch"
    | "run"
    | "submit"
    | "verdict";
  payload: Record<string, unknown>;
};

export type ReplayCaptureSnapshot = {
  seq: number;
  t_ms: number;
  language: string;
  source_code: string;
};

export type ReplaySession = {
  drafts?: Record<string, string>;
  version: number;
  started_at: string;
  elapsed_ms: number;
  last_seq: number;
  last_t_ms: number;
  language: string;
  source_code: string;
};

export async function openReplaySession(
  path: string,
  expectedOwnerId: string,
  initial: { language: string; source_code: string },
  signal?: AbortSignal,
): Promise<ReplaySession> {
  const body = await managementRequest(
    `${path}/session?expectedOwnerId=${encodeURIComponent(expectedOwnerId)}`,
    {
      method: "POST",
      body: initial,
      signal,
    },
  );
  if (
    !isRecord(body) ||
    body.version !== 2 ||
    typeof body.started_at !== "string" ||
    !Number.isFinite(Date.parse(body.started_at)) ||
    typeof body.language !== "string" ||
    typeof body.source_code !== "string" ||
    ![body.elapsed_ms, body.last_seq, body.last_t_ms].every(
      (value) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0,
    )
  )
    throw new Error("Invalid replay session");
  if (
    body.drafts !== undefined &&
    (!isRecord(body.drafts) ||
      !Object.values(body.drafts).every((source) => typeof source === "string"))
  )
    throw new Error("Invalid replay drafts");
  return body as ReplaySession;
}

export function ingestMatchReplayEvents(matchId: string, events: ReplayCaptureEvent[]) {
  return managementRequest(`/matches/${encodeURIComponent(matchId)}/replay/events`, {
    method: "POST",
    body: { events },
  });
}

export function ingestMatchReplaySnapshot(
  matchId: string,
  snapshot: ReplayCaptureSnapshot,
) {
  return managementRequest(`/matches/${encodeURIComponent(matchId)}/replay/snapshots`, {
    method: "POST",
    body: snapshot,
  });
}

export type ReplayRecording = {
  player: { id: string; username: string; displayName: string; avatarUrl: string };
  track: { userId: string; startedAt: string; durationMs: number };
  timeline: MatchReplayTimeline;
};

export async function getReplayRecording(
  path: string,
  signal?: AbortSignal,
): Promise<ReplayRecording> {
  let cursor: number | null = 0;
  let recording: ReplayRecording | null = null;
  while (cursor !== null) {
    const body = await managementRequest(
      `${path}${path.includes("?") ? "&" : "?"}cursor=${cursor}`,
      { signal },
    );
    if (
      !isRecord(body) ||
      !isRecord(body.permissions) ||
      body.permissions.can_view_replay !== true ||
      body.permissions.can_view_source_code !== true ||
      !isRecord(body.player) ||
      typeof body.player.id !== "string" ||
      typeof body.player.username !== "string" ||
      !isRecord(body.track) ||
      typeof body.track.user_id !== "string" ||
      typeof body.track.started_at !== "string" ||
      !Number.isFinite(Date.parse(body.track.started_at)) ||
      typeof body.track.duration_ms !== "number" ||
      body.track.duration_ms < 0 ||
      body.track.user_id !== body.player.id
    )
      throw new Error("Invalid replay recording");
    const playerId = body.player.id;
    const timeline = parseReplayTimeline(body.timeline);
    if (
      !timeline ||
      timeline.events.some((event) => event.userId !== playerId) ||
      timeline.snapshots.some((snapshot) => snapshot.userId !== playerId) ||
      (body.nextCursor !== null &&
        (typeof body.nextCursor !== "number" || body.nextCursor <= cursor))
    )
      throw new Error("Invalid replay page");
    if (!recording)
      recording = {
        player: {
          id: body.player.id,
          username: body.player.username,
          displayName:
            typeof body.player.display_name === "string"
              ? body.player.display_name
              : body.player.username,
          avatarUrl:
            typeof body.player.avatar_url === "string" ? body.player.avatar_url : "",
        },
        track: {
          userId: body.track.user_id,
          startedAt: body.track.started_at,
          durationMs: body.track.duration_ms,
        },
        timeline,
      };
    else {
      if (body.track.user_id !== recording.track.userId)
        throw new Error("Replay player changed during pagination");
      recording.timeline.events.push(...timeline.events);
      recording.timeline.snapshots.push(...timeline.snapshots);
      recording.timeline.durationMs = Math.max(
        recording.timeline.durationMs,
        timeline.durationMs,
      );
    }
    cursor = body.nextCursor as number | null;
  }
  if (!recording) throw new Error("Missing replay recording");
  recording.track.durationMs = recording.timeline.durationMs;
  return recording;
}
