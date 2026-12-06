import { describe, expect, it } from "vitest";
import { buildReplayActivity } from "@/features/match-replay/model/activity";
import { buildReplayPlaybackState } from "@/features/match-replay/model/playback";
import { createMatchReplayFixture } from "./fixtures";

describe("recorded replay activity", () => {
  it("seeks to an action before later edits and snapshots in the same millisecond", () => {
    // Given
    const replay = createMatchReplayFixture({
      timeline: {
        tracks: [
          { userId: "viewer-1", startedAt: "2026-01-01T10:00:00Z", durationMs: 1000 },
        ],
        snapshots: [
          { userId: "viewer-1", seq: 0, tMs: 0, language: "python", sourceCode: "a" },
          {
            userId: "viewer-1",
            seq: 3,
            tMs: 1000,
            language: "python",
            sourceCode: "abc",
          },
        ],
        events: [
          {
            userId: "viewer-1",
            seq: 1,
            tMs: 1000,
            type: "insert",
            payload: { range_offset: 1, range_length: 0, text: "b" },
          },
          {
            userId: "viewer-1",
            seq: 2,
            tMs: 1000,
            type: "submit",
            payload: { action_id: "submit" },
          },
          {
            userId: "viewer-1",
            seq: 3,
            tMs: 1000,
            type: "insert",
            payload: { range_offset: 2, range_length: 0, text: "c" },
          },
        ],
      },
    });
    // When
    const playback = buildReplayPlaybackState(replay, "viewer-1", null);
    // Then
    expect(playback.resolveAtTime(1000, 2).sourceCode).toBe("ab");
    expect(playback.resolveAtTime(1000).sourceCode).toBe("abc");
  });

  it("keeps receipt timestamps, correlations and player isolation", () => {
    // Given
    const replay = createMatchReplayFixture({
      timeline: {
        events: [
          {
            userId: "viewer-1",
            seq: 1,
            tMs: 2000,
            type: "run",
            payload: { action_id: "run-a" },
          },
          {
            userId: "viewer-2",
            seq: 1,
            tMs: 3000,
            type: "submit",
            payload: { action_id: "other" },
          },
          {
            userId: "viewer-1",
            seq: 2,
            tMs: 7000,
            type: "verdict",
            payload: {
              action_id: "run-a",
              execution_id: "execution-a",
              verdict: "accepted",
            },
          },
        ],
      },
    });
    // When
    const activity = buildReplayActivity(replay, "viewer-1");
    // Then
    expect(activity.map((event) => [event.label, event.tMs])).toEqual([
      ["Run", 2000],
      ["Accepted", 7000],
    ]);
    expect(
      activity.every(
        (event) => event.actionId === "run-a" && event.executionId === "execution-a",
      ),
    ).toBe(true);
  });

  it("uses each recording's origin, initial snapshot and checkpoints for seek", () => {
    // Given
    const replay = createMatchReplayFixture({
      timeline: {
        durationMs: 100000,
        tracks: [
          { userId: "viewer-1", startedAt: "2026-01-01T10:00:10Z", durationMs: 8000 },
        ],
        snapshots: [
          {
            userId: "viewer-1",
            seq: 0,
            tMs: 0,
            language: "python",
            sourceCode: "initial",
          },
        ],
        events: [
          {
            userId: "viewer-1",
            seq: 1,
            tMs: 3000,
            type: "insert",
            payload: { range_offset: 7, range_length: 0, text: " text" },
          },
          {
            userId: "viewer-1",
            seq: 2,
            tMs: 8000,
            type: "run",
            payload: { action_id: "run-a" },
          },
        ],
      },
    });
    // When
    const playback = buildReplayPlaybackState(replay, "viewer-1", null);
    // Then
    expect(playback.durationMs).toBe(8000);
    expect(playback.resolveAtTime(0).sourceCode).toBe("initial");
    expect(playback.resolveAtTime(2999).sourceCode).toBe("initial");
    expect(playback.resolveAtTime(3000).sourceCode).toBe("initial text");
    expect(playback.checkpoints.at(-1)).toMatchObject({ label: "Run", tMs: 8000 });
  });
});
