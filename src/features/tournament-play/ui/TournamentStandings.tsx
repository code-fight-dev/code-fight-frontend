"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeftRight, ListFilter } from "lucide-react";
import {
  formatContestPenalty,
  type TournamentStanding,
  type ContestProblem,
} from "@/entities/tournament";
import { ContestRatingChange } from "@/entities/tournament/ui/ContestRatingChange";
import { Button } from "@/shared/ui/Button";
import { TournamentProgress } from "./TournamentProgress";
import { getViewerProfile } from "@/entities/viewer";

export function TournamentStandings({
  standings,
  format,
  viewerId,
  completed = false,
  submissionsAvailable = false,
  replay,
}: {
  standings: TournamentStanding[];
  format?: string;
  viewerId?: string;
  completed?: boolean;
  submissionsAvailable?: boolean;
  replay?: { tournamentId: string; problems: ContestProblem[] };
}) {
  const shared = format === "shared_problem_set";
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const detailId = useId();
  const selected = standings.find((entry) => entry.userId === selectedId);
  const [avatars, setAvatars] = useState<Record<string, string>>({});
  const selectedUsername = selected?.username;
  useEffect(() => {
    if (!selectedUsername || Object.hasOwn(avatars, selectedUsername)) return;
    const controller = new AbortController();
    getViewerProfile(selectedUsername, controller.signal)
      .then((profile) => {
        if (!controller.signal.aborted)
          setAvatars((current) => ({
            ...current,
            [selectedUsername]: profile?.avatarUrl ?? "",
          }));
      })
      .catch(() => {});
    return () => controller.abort();
  }, [selectedUsername, avatars]);
  const visible = standings.filter((entry) =>
    entry.username.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  return (
    <section id="standings" className="tournament-section min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Standings</h2>
        {standings.length > 0 && (
          <label className="tournament-input flex min-w-0 items-center gap-2 rounded-lg px-3">
            <ListFilter
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-(--app-text-muted)"
            />
            <span className="sr-only">Find a participant</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Find a participant"
              className="tournament-focus min-w-0 bg-transparent py-2.5 text-sm"
            />
          </label>
        )}
      </div>
      {standings.length === 0 ? (
        <p>No players have registered.</p>
      ) : (
        <>
          <p className="mb-3 flex items-center gap-2 text-xs text-(--app-text-muted) lg:hidden">
            <ArrowLeftRight aria-hidden="true" className="h-4 w-4 shrink-0" />
            Swipe or scroll to see all columns
          </p>
          <div
            role="region"
            aria-label="Standings, scroll horizontally to see all columns"
            tabIndex={0}
            className="tournament-card tournament-focus overflow-x-auto rounded-xl"
          >
            <table className="tournament-standings w-full text-left text-sm tabular-nums">
              <caption className="sr-only">
                Tournament standings supplied by the server
              </caption>
              <thead>
                <tr>
                  {[
                    "Rank",
                    "Player",
                    ...(shared
                      ? ["Solved", "Penalty", "Judged submissions"]
                      : ["Played", "Wins", "Draws", "Points"]),
                    "Contest rating",
                  ].map((heading) => (
                    <th key={heading} scope="col" className="whitespace-nowrap">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((entry) => (
                  <tr
                    key={entry.userId}
                    data-viewer={entry.userId === viewerId || undefined}
                    className="border-t border-(--app-control-secondary-border)"
                  >
                    <td className="font-semibold">
                      {entry.rank == null ? "—" : "#" + entry.rank}
                    </td>
                    <th scope="row" aria-label={entry.username} className="font-medium">
                      <div className="flex items-center gap-3">
                        {avatars[entry.username] ? (
                          <Image
                            src={avatars[entry.username]}
                            onError={() =>
                              setAvatars((current) => ({
                                ...current,
                                [entry.username]: "",
                              }))
                            }
                            alt=""
                            width={28}
                            height={28}
                            unoptimized
                            className="h-7 w-7 shrink-0 rounded-full object-cover"
                          />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="tournament-badge flex h-7 w-7 shrink-0 justify-center rounded-full"
                          >
                            {entry.username.charAt(0).toUpperCase()}
                          </span>
                        )}
                        <div className="max-w-64 min-w-32">
                          <Link
                            prefetch={false}
                            href={"/u/" + encodeURIComponent(entry.username)}
                            className="tournament-focus wrap-anywhere hover:underline"
                          >
                            {entry.username}
                          </Link>
                          {entry.userId === viewerId && (
                            <span
                              aria-hidden="true"
                              className="ml-2 text-xs font-normal text-(--app-accent-text)"
                            >
                              You
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          aria-label={"View results for " + entry.username}
                          aria-expanded={selectedId === entry.userId}
                          aria-controls={detailId}
                          onClick={() =>
                            setSelectedId(
                              selectedId === entry.userId ? null : entry.userId,
                            )
                          }
                          className="tournament-focus shrink-0 rounded-lg p-2 text-(--app-text-muted) hover:text-(--app-text-strong)"
                        >
                          <ListFilter aria-hidden="true" className="h-4 w-4" />
                        </button>
                      </div>
                    </th>
                    {shared ? (
                      <>
                        <td>{entry.solved ?? "—"}</td>
                        <td className="whitespace-nowrap">
                          {formatContestPenalty(entry.penaltySeconds)}
                        </td>
                        <td>{entry.judgedSubmissions ?? "—"}</td>
                      </>
                    ) : (
                      <>
                        <td>{entry.played}</td>
                        <td>{entry.wins}</td>
                        <td>{entry.draws}</td>
                        <td>{entry.points}</td>
                      </>
                    )}
                    <td className="whitespace-nowrap">
                      <ContestRatingChange {...entry} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!visible.length && (
            <p className="mt-4 text-sm text-(--app-text-muted)">
              No participant matches this name.
            </p>
          )}
          {selected && (
            <div id={detailId} className="mt-4">
              <TournamentProgress
                entry={selected}
                shared={shared}
                completed={completed}
                title={selected.username + "'s result"}
              />
              <div className="mt-3 flex flex-wrap items-center gap-4">
                {completed &&
                  shared &&
                  replay?.problems.map((problem) => (
                    <Link
                      key={problem.taskId}
                      href={`/tournaments/${encodeURIComponent(replay.tournamentId)}/problems/${encodeURIComponent(problem.taskId)}/replay?userId=${encodeURIComponent(selected.userId)}`}
                      className="tournament-focus rounded-md text-sm font-semibold text-(--app-accent-text)"
                    >
                      Replay {problem.position}. {problem.title}
                    </Link>
                  ))}
                <Link
                  prefetch={false}
                  href={"/u/" + encodeURIComponent(selected.username)}
                  className="tournament-focus text-sm font-semibold text-(--app-accent-text)"
                >
                  View profile
                </Link>
                {selected.userId === viewerId && shared && submissionsAvailable && (
                  <a
                    href="#submissions"
                    className="tournament-focus text-sm font-semibold text-(--app-accent-text)"
                  >
                    View your submissions
                  </a>
                )}
                <Button variant="ghost" onClick={() => setSelectedId(null)}>
                  Close participant result
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
