"use client";

import Link from "next/link";
import { useState } from "react";
import {
  changeTournamentStatus,
  joinTournament,
  scheduleTournamentMatch,
} from "@/entities/tournament";
import { startMatch } from "@/entities/match/client";
import { useViewerSession } from "@/entities/viewer";
import { TournamentSchedule } from "@/entities/tournament/ui/TournamentSchedule";
import { Button } from "@/shared/ui/Button";
import { ManagementError } from "@/shared/api/management";
import { useTournamentBoard } from "./model/useTournamentBoard";
import { TournamentStandings } from "./ui/TournamentStandings";
import { TournamentFixtures } from "./ui/TournamentFixtures";
import { ContestProblems } from "./ui/ContestProblems";
import { TournamentBracketView } from "./ui/TournamentBracketView";
import { TournamentFormatLabel, TournamentStatusBadge } from "./ui/TournamentMeta";
import { TournamentProgress } from "./ui/TournamentProgress";
import { TournamentSectionNav } from "./ui/TournamentSectionNav";
import { TournamentClock } from "./ui/TournamentClock";
import { ContestSubmissions } from "./ui/ContestSubmissions";

export function TournamentBoardView({ id }: { id: string }) {
  const { viewer, isLoading } = useViewerSession();
  const { board, error, busy, refresh, act } = useTournamentBoard(id);
  const [confirmedMatches, setConfirmedMatches] = useState<string[]>([]);
  const [rejectedRegistration, setRejectedRegistration] = useState<string | null>(null);

  if (!board)
    return error ? (
      <div role="alert">
        {error}
        <Button onClick={() => void refresh()}>Try again</Button>
      </div>
    ) : (
      <p role="status">Loading tournament…</p>
    );

  const { tournament, standings, fixtures } = board;
  const shared = tournament.format === "shared_problem_set";
  const elimination = tournament.format === "single_elimination";
  const roundRobin = !tournament.format || tournament.format === "round_robin";
  const registered = standings.some((entry) => entry.userId === viewer?.id);
  const canManage =
    viewer?.role === "admin" ||
    (viewer?.role === "organizer" && viewer.id === tournament.ownerId);
  const scheduled = tournament.startsAt !== null;
  const registrationKey = JSON.stringify([
    tournament.id,
    viewer?.id,
    tournament.configVersion,
  ]);
  const registrationRejected = rejectedRegistration === registrationKey;
  const ownStanding = standings.find((entry) => entry.userId === viewer?.id);
  const hasProblems = shared && Boolean(board.problems?.length);
  const hasBracket = elimination && Boolean(board.bracket?.slots.length);
  const ownMatches = fixtures.filter(
    (fixture) =>
      fixture.matchId &&
      (fixture.player1 === viewer?.username || fixture.player2 === viewer?.username) &&
      (fixture.status === "pending" || fixture.status === "running"),
  );
  const currentMatch =
    tournament.status === "running" && ownMatches.length === 1 ? ownMatches[0] : null;
  const sections = [
    { id: "overview", label: "Overview" },
    ...(hasProblems ? [{ id: "problems", label: "Problems" }] : []),
    ...(standings.length ? [{ id: "standings", label: "Standings" }] : []),
    ...(hasBracket ? [{ id: "bracket", label: "Bracket" }] : []),
    ...(roundRobin && fixtures.length ? [{ id: "matches", label: "Matches" }] : []),
    ...(hasProblems && registered ? [{ id: "submissions", label: "Submissions" }] : []),
  ];

  return (
    <div aria-busy={busy} className="grid min-w-0 gap-6">
      <header id="overview" className="tournament-section min-w-0">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <TournamentStatusBadge status={tournament.status} scheduled={scheduled} />
          <TournamentFormatLabel format={tournament.format} />
        </div>
        <h1 className="text-3xl leading-tight font-semibold wrap-anywhere sm:text-4xl">
          {tournament.title}
        </h1>
        {tournament.description && (
          <p className="mt-3 max-w-3xl text-sm leading-7 whitespace-pre-wrap text-(--app-text-muted)">
            {tournament.description}
          </p>
        )}
        <TournamentSchedule schedule={tournament} />
      </header>
      <div className="flex flex-wrap items-center gap-3">
        {registered && <span>Registered</span>}
        {registered && hasProblems && tournament.status === "running" && (
          <Button
            href={`/tournaments/${encodeURIComponent(id)}/problems/${encodeURIComponent(board.problems![0].taskId)}`}
          >
            Continue contest
          </Button>
        )}
        {currentMatch && (
          <Button href={`/arena/match/${encodeURIComponent(currentMatch.matchId!)}`}>
            Enter match
          </Button>
        )}
        {tournament.status === "completed" && standings.length > 0 && (
          <Button href="#standings">View results</Button>
        )}
        {(shared || roundRobin || elimination) &&
          tournament.status === "published" &&
          !registered &&
          (viewer ? (
            <Button
              disabled={busy || registrationRejected}
              onClick={() =>
                void act(async (signal) => {
                  try {
                    await joinTournament(id, signal);
                  } catch (error) {
                    if (
                      !signal.aborted &&
                      error instanceof ManagementError &&
                      error.status === 409
                    ) {
                      setRejectedRegistration(registrationKey);
                    }
                    throw error;
                  }
                })
              }
            >
              Join tournament
            </Button>
          ) : (
            !isLoading && (
              <Link href="/signin" className="underline">
                Sign in to join
              </Link>
            )
          ))}
        {tournament.status === "published" && !registered && registrationRejected && (
          <span>Registration unavailable</span>
        )}
        {roundRobin && canManage && !scheduled && tournament.status === "published" && (
          <Button
            disabled={busy || standings.length < 2}
            onClick={() =>
              void act(() =>
                changeTournamentStatus(id, "running", tournament.configVersion),
              )
            }
          >
            Close registration and start
          </Button>
        )}
        {roundRobin && canManage && !scheduled && tournament.status === "running" && (
          <Button
            disabled={busy || fixtures.some((fixture) => fixture.status !== "finished")}
            onClick={() =>
              void act(() =>
                changeTournamentStatus(id, "completed", tournament.configVersion),
              )
            }
          >
            Finalize tournament
          </Button>
        )}
        <Button variant="secondary" disabled={busy} onClick={() => void refresh()}>
          Refresh results
        </Button>
      </div>
      {tournament.status === "running" && <TournamentClock endsAt={tournament.endsAt} />}
      {sections.length > 1 && <TournamentSectionNav sections={sections} />}
      {ownStanding && tournament.status !== "published" && (
        <TournamentProgress
          entry={ownStanding}
          shared={shared}
          completed={tournament.status === "completed"}
        />
      )}
      {scheduled && tournament.status !== "completed" && (
        <p className="text-xs text-(--app-text-muted)">
          This tournament starts and ends automatically.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {shared && (
        <>
          <p className="tournament-notice rounded-xl px-4 py-3 text-sm leading-6">
            {tournament.status === "completed"
              ? "Final contest results"
              : "After the submission deadline, results remain provisional while admitted solutions await Judge verdicts."}
          </p>
          {hasProblems ? (
            <ContestProblems id={id} problems={board.problems ?? []} />
          ) : (
            <p>Problems will appear after the scheduled start.</p>
          )}
        </>
      )}
      {elimination &&
        board.bracket &&
        (hasBracket || tournament.status === "completed") && (
          <TournamentBracketView
            key={`${tournament.id}:${viewer?.id ?? "guest"}`}
            bracket={board.bracket}
            fixtures={fixtures}
            standings={standings}
            status={tournament.status}
            viewerId={viewer?.id}
            canManage={canManage}
            busy={busy}
            confirmedMatches={confirmedMatches}
            onSchedule={(fixtureId) =>
              void act(() => scheduleTournamentMatch(id, fixtureId))
            }
            onReady={(matchId) =>
              void act(async (signal) => {
                await startMatch(matchId);
                if (!signal.aborted)
                  setConfirmedMatches((current) => [...current, matchId]);
              })
            }
          />
        )}
      {elimination && !hasBracket && tournament.status !== "completed" && (
        <p>The bracket will appear after the scheduled start.</p>
      )}
      {shared || roundRobin || elimination ? (
        <TournamentStandings
          standings={standings}
          format={tournament.format}
          viewerId={viewer?.id}
          completed={tournament.status === "completed"}
          submissionsAvailable={hasProblems && registered}
          replay={
            shared && registered && tournament.status === "completed"
              ? { tournamentId: id, problems: board.problems ?? [] }
              : undefined
          }
        />
      ) : (
        <p>This tournament format is not supported yet.</p>
      )}
      {roundRobin && (
        <TournamentFixtures
          fixtures={fixtures}
          status={tournament.status}
          username={viewer?.username}
          canManage={canManage}
          busy={busy}
          confirmedMatches={confirmedMatches}
          onSchedule={(fixtureId) =>
            void act(() => scheduleTournamentMatch(id, fixtureId))
          }
          onReady={(matchId) =>
            void act(async (signal) => {
              await startMatch(matchId);
              if (!signal.aborted)
                setConfirmedMatches((current) => [...current, matchId]);
            })
          }
        />
      )}
      {hasProblems && registered && viewer && (
        <ContestSubmissions
          key={`${id}:${viewer.id}`}
          tournamentId={id}
          problems={board.problems!}
        />
      )}
    </div>
  );
}
