"use client";

export {
  createMatchSubmission,
  getCurrentMatch,
  getMatch,
  getMatchReplay,
  joinQueue,
  leaveQueue,
  startMatch,
  surrenderMatch,
  type CreateMatchSubmissionPayload,
  type JoinQueueInput,
} from "./api/client";
export { subscribeArenaEvents } from "./api/events";
export {
  ingestMatchReplayEvents,
  ingestMatchReplaySnapshot,
  openReplaySession,
  getReplayRecording,
  type ReplayRecording,
  type ReplaySession,
  type ReplayCaptureEvent,
  type ReplayCaptureSnapshot,
} from "./api/replayCapture";
