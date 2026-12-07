"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useViewerSession } from "@/entities/viewer";
import type { PublishedTournament } from "@/entities/tournament";
import { TournamentSchedule } from "@/entities/tournament/ui/TournamentSchedule";
import { useTournamentBoard } from "@/features/tournament-play/model/useTournamentBoard";
import { ContestProblems } from "@/features/tournament-play/ui/ContestProblems";
import { Button } from "@/shared/ui/Button";
import { Container } from "@/shared/ui/Container";
import { useContestProblem } from "../model/useContestProblem";
import { ChallengeWorkspace } from "./ChallengeWorkspace";
import { TournamentClock } from "@/features/tournament-play/ui/TournamentClock";
import {
  TournamentFormatLabel,
  TournamentStatusBadge,
} from "@/features/tournament-play/ui/TournamentMeta";
import { useContestActivity } from "../model/useContestActivity";
import type { TaskSubmissionSummary } from "@/entities/challenge";
import { formatContestPenalty } from "@/entities/tournament";
import { ManagementError } from "@/shared/api/management";

function ContestProblemEditor({
  id,
  taskId,
  tournament,
  registered,
  viewerId,
  onRefresh,
  onObserve,
  onAccessError,
}: {
  id: string;
  taskId: string;
  tournament: PublishedTournament;
  registered: boolean;
  viewerId?: string;
  onRefresh: () => void;
  onObserve: (taskId: string, history: TaskSubmissionSummary[]) => void;
  onAccessError: (error: unknown) => void;
}) {
  const { challenge, error, loading, refresh, accessError, rejectAccess } =
    useContestProblem(taskId, id, tournament.status === "completed", viewerId);
  const closed = tournament.status === "completed";
  useEffect(() => {
    if (accessError)
      onAccessError(
        new ManagementError(
          "Your session no longer has access to contest activity.",
          accessError,
        ),
      );
  }, [accessError, onAccessError]);
  useEffect(() => {
    if (challenge) onObserve(taskId, challenge.submissionHistory);
  }, [challenge, taskId, onObserve]);
  function onSubmissionError(error: unknown) {
    rejectAccess(error);
    // A 409 can also occur before startsAt; refetch without latching a closed window.
    onRefresh();
  }
  if (accessError)
    return (
      <div role="alert" className="mx-auto mt-4 max-w-5xl px-4">
        <p>
          Your session no longer has access to contest submissions. Sign in again or
          return to the contest.
        </p>
        {accessError === 401 && (
          <Link href="/signin" className="mt-3 inline-block underline">
            Sign in
          </Link>
        )}
      </div>
    );
  return (
    <>
      <Container className="mt-4">
        {closed ? (
          <div className="space-y-2">
            <p role="status">Submissions are closed. The contest results are final.</p>
            {registered && (
              <Link
                className="tournament-focus inline-block rounded-md text-sm text-(--app-accent-text)"
                href={`/tournaments/${encodeURIComponent(id)}/problems/${encodeURIComponent(taskId)}/replay`}
              >
                View your replay
              </Link>
            )}
          </div>
        ) : !registered ? (
          <p>Register for this contest to submit solutions.</p>
        ) : (
          <p>Solutions submitted here count only for this contest.</p>
        )}
        {loading && <p role="status">Loading contest problem…</p>}
        {error && (
          <div role="alert">
            <p>{error}</p>
            <Button variant="secondary" onClick={() => void refresh()}>
              Retry problem
            </Button>
          </div>
        )}
        {challenge && (
          <Button variant="secondary" className="mt-3" onClick={() => void refresh()}>
            Refresh submissions
          </Button>
        )}
      </Container>
      {challenge && (
        <ChallengeWorkspace
          challenge={challenge}
          contest={{
            tournamentId: id,
            canSubmit: registered && tournament.status === "running" && !closed,
            ...(viewerId && registered
              ? {
                  replay: {
                    viewerId,
                    enabled: tournament.status === "running" && !closed,
                    recover: closed,
                  },
                }
              : {}),
            onSubmissionError,
            onSubmissionSettled: onRefresh,
          }}
        />
      )}
    </>
  );
}

export function ContestWorkspace({ id, taskId }: { id: string; taskId: string }) {
  const { viewer, isLoading, isSigningOut } = useViewerSession();
  const { board, error, refresh } = useTournamentBoard(id);
  const problem = board?.problems?.find((item) => item.taskId === taskId);
  const ownStanding = board?.standings.find((item) => item.userId === viewer?.id);
  const activity = useContestActivity(
    id,
    (board?.problems ?? []).map((problem) => problem.taskId),
    ownStanding && !isSigningOut ? viewer?.id : undefined,
  );
  return (
    <section className="py-5 sm:py-6">
      <Container>
        <Link
          href={`/tournaments/${encodeURIComponent(id)}`}
          className="tournament-focus text-sm text-(--app-text-muted) hover:text-(--app-text-strong)"
        >
          Contest overview and standings
        </Link>
        {!board && !error && <p role="status">Loading contest…</p>}
        {error && (
          <div role="alert">
            <p>{error}</p>
            <Button variant="secondary" onClick={() => void refresh()}>
              Retry contest
            </Button>
          </div>
        )}
        {board && (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <TournamentStatusBadge
                status={board.tournament.status}
                scheduled={!!board.tournament.startsAt}
              />
              <TournamentFormatLabel format={board.tournament.format} />
            </div>
            <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
              <h1 className="text-2xl font-semibold wrap-anywhere">
                {board.tournament.title}
              </h1>
              <div className="flex flex-wrap gap-4 text-sm">
                <Link
                  className="tournament-focus font-semibold text-(--app-accent-text)"
                  href={`/tournaments/${encodeURIComponent(id)}#standings`}
                >
                  Standings
                </Link>
                {ownStanding && (
                  <Link
                    className="tournament-focus font-semibold text-(--app-accent-text)"
                    href={`/tournaments/${encodeURIComponent(id)}#submissions`}
                  >
                    Your submissions
                  </Link>
                )}
              </div>
            </div>
            <div className="my-3 flex flex-wrap items-center justify-between gap-3">
              {board.tournament.status === "running" && (
                <TournamentClock endsAt={board.tournament.endsAt} />
              )}
              {ownStanding && (
                <p className="text-sm text-(--app-text-muted)">
                  {ownStanding.solved ?? "—"} solved ·{" "}
                  {formatContestPenalty(ownStanding.penaltySeconds)} penalty
                </p>
              )}
            </div>
            <details className="mb-4 text-xs text-(--app-text-muted)">
              <summary className="tournament-focus w-fit cursor-pointer py-1">
                Contest schedule
              </summary>
              <TournamentSchedule schedule={board.tournament} />
            </details>
            {board.tournament.format === "shared_problem_set" ? (
              <ContestProblems
                id={id}
                problems={board.problems ?? []}
                selectedTaskId={taskId}
                compact
                progress={activity.progress}
              />
            ) : (
              <p>This tournament does not use a shared problem-set.</p>
            )}
            {!problem && (
              <p className="mt-4">This problem is not available in the contest yet.</p>
            )}
            {ownStanding && Boolean(board.problems?.length) && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-(--app-text-muted)">
                <p>Problem indicators reflect available recent contest attempts.</p>
                <button
                  type="button"
                  disabled={activity.loading || !!activity.accessError}
                  onClick={() => void activity.refresh()}
                  className="tournament-focus rounded-md px-2 py-1.5 underline disabled:opacity-60"
                >
                  {activity.loading ? "Loading activity…" : "Refresh problem activity"}
                </button>
              </div>
            )}
            {activity.error && (
              <p role="alert" className="mt-2 text-sm text-(--app-text-muted)">
                {activity.error}{" "}
                {activity.accessError
                  ? "Sign in again or return to the contest."
                  : "Use Refresh problem activity to retry."}
              </p>
            )}
          </>
        )}
      </Container>
      {board?.tournament.format === "shared_problem_set" &&
        problem &&
        !isLoading &&
        !isSigningOut && (
          <ContestProblemEditor
            key={`${id}:${taskId}:${viewer?.id ?? "guest"}`}
            id={id}
            taskId={taskId}
            viewerId={viewer?.id}
            tournament={board.tournament}
            registered={Boolean(
              viewer && board.standings.some((item) => item.userId === viewer.id),
            )}
            onRefresh={() => void refresh()}
            onObserve={activity.observe}
            onAccessError={activity.rejectAccess}
          />
        )}
    </section>
  );
}
