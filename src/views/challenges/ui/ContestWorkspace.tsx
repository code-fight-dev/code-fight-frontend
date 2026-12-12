"use client";

import Link from "next/link";
import { useViewerSession } from "@/entities/viewer";
import type { PublishedTournament } from "@/entities/tournament";
import { TournamentSchedule } from "@/entities/tournament/ui/TournamentSchedule";
import { useTournamentBoard } from "@/features/tournament-play/model/useTournamentBoard";
import { ContestProblems } from "@/features/tournament-play/ui/ContestProblems";
import { Button } from "@/shared/ui/Button";
import { Container } from "@/shared/ui/Container";
import { useContestProblem } from "../model/useContestProblem";
import { ChallengeWorkspace } from "./ChallengeWorkspace";

function ContestProblemEditor({
  id,
  taskId,
  tournament,
  registered,
  viewerId,
  onRefresh,
}: {
  id: string;
  taskId: string;
  tournament: PublishedTournament;
  registered: boolean;
  viewerId?: string;
  onRefresh: () => void;
}) {
  const { challenge, error, loading, refresh, accessError, rejectAccess } =
    useContestProblem(taskId, id, tournament.status === "completed", viewerId);
  const closed = tournament.status === "completed";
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
          <p role="status">Submissions are closed. The contest results are final.</p>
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
  return (
    <section className="py-8">
      <Container>
        <Link href={`/tournaments/${encodeURIComponent(id)}`} className="underline">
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
            <h1 className="mt-4 text-3xl font-semibold wrap-break-word">
              {board.tournament.title}
            </h1>
            <TournamentSchedule schedule={board.tournament} />
            {board.tournament.format === "shared_problem_set" ? (
              <ContestProblems
                id={id}
                problems={board.problems ?? []}
                selectedTaskId={taskId}
              />
            ) : (
              <p>This tournament does not use a shared problem-set.</p>
            )}
            {!problem && (
              <p className="mt-4">This problem is not available in the contest yet.</p>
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
          />
        )}
    </section>
  );
}
