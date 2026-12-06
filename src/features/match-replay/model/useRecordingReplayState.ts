"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getReplayRecording, type ReplayRecording } from "@/entities/match/client";
import { useViewerSession } from "@/entities/viewer";
import { ManagementError } from "@/shared/api/management";
import { buildRecordingPlayback } from "./playback/recording";
import { clampTime } from "./replay-state/helpers";
import { useReplayClock } from "./replay-state/useReplayClock";

type Controls = {
  key: string;
  time: number;
  playing: boolean;
  speed: number;
  seq?: number;
};
function initialControls(key: string): Controls {
  return { key, time: 0, playing: false, speed: 1 };
}

export function useRecordingReplayState(path: string) {
  const { viewer, isSigningOut } = useViewerSession();
  const [retry, setRetry] = useState(0);
  const key = `${path}:${viewer?.id}:${retry}`;
  const [result, setResult] = useState<{
    key: string;
    recording: ReplayRecording | null;
    error: string;
  } | null>(null);
  const current = !isSigningOut && result?.key === key ? result : null;
  const recording = current?.recording ?? null;
  const [savedControls, setControls] = useState(() => initialControls(key));
  const controls = savedControls.key === key ? savedControls : initialControls(key);
  const setCurrentTimeMs = useCallback(
    (time: number) =>
      setControls((current) => ({
        ...(current.key === key ? current : initialControls(key)),
        time,
      })),
    [key],
  );
  const setIsPlaying = useCallback(
    (playing: boolean) =>
      setControls((current) => ({
        ...(current.key === key ? current : initialControls(key)),
        playing,
      })),
    [key],
  );

  useEffect(() => {
    if (!viewer?.id || isSigningOut) return;
    const controller = new AbortController();
    void getReplayRecording(path, controller.signal)
      .then((recording) => {
        if (!controller.signal.aborted) setResult({ key, recording, error: "" });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setResult({
            key,
            recording: null,
            error:
              error instanceof ManagementError && error.status === 404
                ? "No recording is available for this player and problem."
                : error instanceof Error
                  ? error.message
                  : "Could not load this recording.",
          });
      });
    return () => controller.abort();
  }, [path, viewer?.id, key, isSigningOut]);

  const built = useMemo(() => {
    try {
      return {
        playback: recording ? buildRecordingPlayback(recording) : null,
        error: "",
      };
    } catch (error) {
      return {
        playback: null,
        error: error instanceof Error ? error.message : "Invalid replay timeline.",
      };
    }
  }, [recording]);
  const playback = built.playback;
  const durationMs = playback?.durationMs ?? 0;
  const timeMs = clampTime(controls.time, durationMs);
  const resolved = useMemo(() => {
    try {
      return { state: playback?.resolveAtTime(timeMs, controls.seq), error: "" };
    } catch (error) {
      return {
        state: undefined,
        error: error instanceof Error ? error.message : "Invalid replay timeline.",
      };
    }
  }, [playback, timeMs, controls.seq]);
  useReplayClock({
    isPlaying: controls.playing,
    durationMs,
    safeCurrentTimeMs: timeMs,
    playbackSpeed: controls.speed,
    setCurrentTimeMs,
    setIsPlaying,
  });
  function seekToTime(value: number, seq?: number) {
    setControls({ ...controls, time: clampTime(value, durationMs), playing: false, seq });
  }
  return {
    recording,
    loading: Boolean(viewer?.id && !isSigningOut && !current),
    error:
      !viewer?.id || isSigningOut
        ? "Sign in to view this recording."
        : current?.error || built.error || resolved.error,
    currentCode: resolved.state?.sourceCode ?? "",
    currentLanguage: resolved.state?.language ?? "typescript",
    currentTimeMs: timeMs,
    durationMs,
    isPlaying: controls.playing,
    playbackSpeed: controls.speed,
    checkpoints: playback?.checkpoints ?? [],
    currentCheckpointIndex: resolved.state?.checkpointIndex ?? 0,
    activity: playback?.activity ?? [],
    seekToTime,
    seekToCheckpoint: (index: number) =>
      seekToTime(
        playback?.checkpoints[index]?.tMs ?? 0,
        playback?.checkpoints[index]?.seq,
      ),
    setPlaybackSpeed: (speed: number) => {
      if ([1, 2, 4, 8].includes(speed))
        setControls((current) => ({
          ...(current.key === key ? current : initialControls(key)),
          speed,
        }));
    },
    togglePlayback: () => {
      if (durationMs <= 0) return;
      setControls({
        ...controls,
        time: timeMs >= durationMs ? 0 : controls.time,
        playing: !controls.playing,
        seq: undefined,
      });
    },
    refresh: () => setRetry((retry) => retry + 1),
  };
}
