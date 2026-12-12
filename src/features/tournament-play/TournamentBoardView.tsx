"use client";

import Link from "next/link";
import { useState } from "react";
import {
  changeTournamentStatus,
  joinTournament,
  scheduleTournamentMatch,
  getTournamentStatusLabel,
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

  return (
    <div aria-busy={busy} className="grid gap-8">
      <header>
        <h1 className="text-4xl font-semibold">{tournament.title}</h1>
        {tournament.description && (
          <p className="mt-3 whitespace-pre-wrap">{tournament.description}</p>
        )}
        <p className="mt-3">{getTournamentStatusLabel(tournament.status, scheduled)}</p>
        <TournamentSchedule schedule={tournament} />
      </header>
      <div className="flex flex-wrap items-center gap-3">
        {registered && <span>Registered</span>}
        {(shared || roundRobin) &&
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
      {scheduled && tournament.status !== "completed" && (
        <p className="text-sm text-(--app-text-soft)">
          This tournament starts and ends automatically.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {shared && (
        <>
          <p className="text-sm text-(--app-text-soft)">
            {tournament.status === "completed"
              ? "Final contest results"
              : "After the submission deadline, results remain provisional while admitted solutions await Judge verdicts."}
          </p>
          <ContestProblems id={id} problems={board.problems ?? []} />
        </>
      )}
      {shared || roundRobin ? (
        <TournamentStandings standings={standings} format={tournament.format} />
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
    </div>
  );
}
