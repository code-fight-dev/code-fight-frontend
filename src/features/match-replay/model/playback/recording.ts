import type { ReplayRecording } from "@/entities/match/client";
import { buildRecordedActivity } from "../activity";
import { filterPlayerEvents, filterPlayerSnapshots } from "./timeline";
import { resolveViewStateAtTime } from "./resolver";
import type { ReplayTrack } from "./types";

export function buildRecordingPlayback(recording: ReplayRecording) {
  const snapshots = filterPlayerSnapshots(recording, recording.player.id);
  const initial = snapshots.find((snapshot) => snapshot.seq === 0 && snapshot.tMs === 0);
  if (!initial) throw new Error("This recording has no initial editor state.");
  const activity = buildRecordedActivity(recording.timeline.events, recording.player.id);
  const track: ReplayTrack = {
    initialLanguage: initial.language,
    initialSourceCode: initial.sourceCode,
    durationMs: recording.timeline.durationMs,
    events: filterPlayerEvents(recording, recording.player.id),
    snapshots,
    checkpoints: [
      { id: "start", label: "Start", tMs: 0 },
      ...activity.map((event) => ({
        id: event.id,
        label: event.label,
        tMs: event.tMs,
        seq: event.seq,
      })),
    ],
  };
  return {
    activity,
    checkpoints: track.checkpoints,
    durationMs: track.durationMs,
    resolveAtTime: (tMs: number, seq?: number) => resolveViewStateAtTime(track, tMs, seq),
  };
}
