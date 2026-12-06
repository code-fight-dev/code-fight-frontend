"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useTournamentBoard } from "@/features/tournament-play/model/useTournamentBoard";
import { useRecordingReplayState } from "@/features/match-replay/model/useRecordingReplayState";
import { ArenaReplayTimelinePanel } from "@/views/arena-replay-room/ui/ArenaReplayTimelinePanel";
import { ReplayEventsPanel } from "@/views/arena-replay-room/ui/ReplayEventsPanel";
import { Container } from "@/shared/ui/Container";
import { Button } from "@/shared/ui/Button";

const ReplayCodePanel = dynamic(
  () =>
    import("@/views/arena-replay-room/ui/ArenaReplayCodePanel").then(
      (module) => module.ArenaReplayCodePanel,
    ),
  { ssr: false },
);

export function TournamentReplayPageView({
  id,
  taskId,
  userId,
}: {
  id: string;
  taskId: string;
  userId?: string;
}) {
  const path = `/tournaments/${encodeURIComponent(id)}/problems/${encodeURIComponent(taskId)}/replay${userId ? `?userId=${encodeURIComponent(userId)}` : ""}`;
  const state = useRecordingReplayState(path);
  const { board } = useTournamentBoard(id);
  const problem = board?.problems?.find((problem) => problem.taskId === taskId);
  const title = problem?.title ?? "Contest problem";
  return (
    <section className="challenge-page replay-workspace py-5">
      <Container className="max-w-none 2xl:max-w-470">
        <header className="challenge-panel mb-3 space-y-3 rounded-xl p-4">
          <Link
            href={`/tournaments/${encodeURIComponent(id)}`}
            className="challenge-focus-ring inline-block rounded-md text-sm text-(--app-accent-text)"
          >
            Back to contest results
          </Link>
          <h1 className="text-xl font-semibold">
            {board?.tournament.title ?? "Contest"} · Replay
          </h1>
          <p className="text-sm text-(--app-text-muted)">
            {title}
            {state.recording ? ` · ${state.recording.player.displayName}` : ""}
          </p>
          {!!board?.problems?.length && (
            <nav aria-label="Replay problems" className="flex flex-wrap gap-2">
              {board.problems.map((problem) => (
                <Link
                  key={problem.taskId}
                  aria-current={problem.taskId === taskId ? "page" : undefined}
                  href={`/tournaments/${encodeURIComponent(id)}/problems/${encodeURIComponent(problem.taskId)}/replay${userId ? `?userId=${encodeURIComponent(userId)}` : ""}`}
                  className="challenge-focus-ring rounded-lg border border-(--app-option-border) px-3 py-2 text-sm aria-[current=page]:bg-(--app-option-active-bg)"
                >
                  {problem.position}. {problem.title}
                </Link>
              ))}
            </nav>
          )}
        </header>
        {state.loading ? (
          <p role="status">Loading recording…</p>
        ) : state.error ? (
          <div role="alert" className="challenge-panel space-y-3 rounded-xl p-4">
            <h2 className="font-semibold">Replay unavailable</h2>
            <p>{state.error}</p>
            <Button variant="secondary" onClick={state.refresh}>
              Retry replay
            </Button>
          </div>
        ) : (
          state.recording && (
            <div className="grid min-h-128 min-w-0 gap-3 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)_16rem]">
              <ArenaReplayTimelinePanel
                {...state}
                onSeekToTime={state.seekToTime}
                onSeekToCheckpoint={state.seekToCheckpoint}
                onTogglePlayback={state.togglePlayback}
                onChangePlaybackSpeed={state.setPlaybackSpeed}
              />
              <ReplayCodePanel
                canViewSourceCode
                language={state.currentLanguage}
                code={state.currentCode}
                title={title}
              />
              <div className="lg:col-span-2 xl:col-span-1">
                <ReplayEventsPanel events={state.activity} onSeek={state.seekToTime} />
              </div>
            </div>
          )
        )}
      </Container>
    </section>
  );
}
