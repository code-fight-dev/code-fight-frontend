import type { MatchReplay, MatchReplayTimelineEvent } from "@/entities/match";
import { resolveMatchStartTimestamp } from "./playback/checkpoints";

export type ReplayActivity = {
  id: string;
  tMs: number;
  seq?: number;
  label: string;
  actionId?: string;
  executionId?: string;
};

const VERDICTS: Record<string, string> = {
  accepted: "Accepted",
  wrong_answer: "Wrong Answer",
  time_limit_exceeded: "Time Limit Exceeded",
  memory_limit_exceeded: "Memory Limit Exceeded",
  compile_error: "Compilation Error",
  runtime_error: "Runtime Error",
  system_error: "Judge Error",
  output_limit_exceeded: "Output Limit Exceeded",
};

export function buildRecordedActivity(
  events: MatchReplayTimelineEvent[],
  playerId: string,
): ReplayActivity[] {
  const captured = events.filter(
    (event) =>
      event.userId === playerId &&
      (event.type === "run" || event.type === "submit" || event.type === "verdict"),
  );
  const executions = new Map(
    captured.flatMap((event) =>
      typeof event.payload.action_id === "string" &&
      typeof event.payload.execution_id === "string"
        ? [[event.payload.action_id, event.payload.execution_id] as const]
        : [],
    ),
  );
  if (captured.length) {
    const seenActions = new Set<string>();
    return captured
      .filter((event) => {
        if (event.type === "verdict" || typeof event.payload.action_id !== "string")
          return true;
        if (seenActions.has(event.payload.action_id)) return false;
        seenActions.add(event.payload.action_id);
        return true;
      })
      .map((event) => ({
        id: `event:${event.seq}`,
        seq: event.seq,
        tMs: event.tMs,
        label:
          event.type === "run"
            ? "Run"
            : event.type === "submit"
              ? "Submit"
              : (VERDICTS[String(event.payload.verdict)] ??
                (event.payload.status === "failed"
                  ? "Judge Error"
                  : String(
                      event.payload.verdict || event.payload.status || "Judge result",
                    ).replaceAll("_", " "))),
        actionId:
          typeof event.payload.action_id === "string"
            ? event.payload.action_id
            : undefined,
        executionId:
          typeof event.payload.execution_id === "string"
            ? event.payload.execution_id
            : executions.get(String(event.payload.action_id)),
      }))
      .sort(
        (a, b) =>
          a.tMs - b.tMs || Number(a.id.split(":")[1]) - Number(b.id.split(":")[1]),
      );
  }

  return [];
}

export function buildReplayActivity(
  replay: MatchReplay,
  playerId: string,
): ReplayActivity[] {
  const captured = buildRecordedActivity(replay.timeline.events, playerId);
  if (captured.length) return captured;
  // Legacy replays contain submission timestamps but no client-observed verdict events.
  const start = resolveMatchStartTimestamp(replay);
  return replay.timeline.submissions
    .filter((submission) => submission.userId === playerId)
    .map((submission) => ({
      id: `submission:${submission.id}`,
      tMs: Math.max(0, Date.parse(submission.createdAt) - start),
      label: "Submit",
      executionId: submission.id,
    }));
}
