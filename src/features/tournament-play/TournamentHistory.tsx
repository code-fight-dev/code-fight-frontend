"use client";

import Link from "next/link";
import { useViewerSession } from "@/entities/viewer";
import { TournamentSchedule } from "@/entities/tournament/ui/TournamentSchedule";
import { ContestRatingChange } from "@/entities/tournament/ui/ContestRatingChange";
import { getTournamentStatusLabel, formatContestPenalty } from "@/entities/tournament";
import { LocalTimestamp } from "@/shared/ui/LocalTimestamp";
import { Button } from "@/shared/ui/Button";
import { useTournamentHistory } from "./model/useTournamentHistory";

function ParticipationHistory() {
  const { page, loading, error, retry, loadMore } = useTournamentHistory();
  return (
    <section
      className="mt-12"
      aria-labelledby="participation-history-title"
      aria-busy={loading}
    >
      <h2 id="participation-history-title" className="mb-5 text-2xl font-semibold">
        Your participation history
      </h2>
      {error && (
        <div role="alert" className="mb-4">
          <p>{error}</p>
          <Button variant="secondary" disabled={loading} onClick={() => void retry()}>
            Try again
          </Button>
        </div>
      )}
      {loading && !page.items.length && (
        <p role="status">Loading participation history…</p>
      )}
      {!loading && !error && !page.items.length && (
        <p>You have not joined any tournaments yet.</p>
      )}
      <ul className="grid gap-4 sm:grid-cols-2">
        {page.items.map((item) => (
          <li key={item.tournamentId} className="app-surface rounded-2xl p-5">
            <Link
              href={`/tournaments/${item.tournamentId}`}
              className="text-xl font-semibold underline"
            >
              {item.title}
            </Link>
            <p className="mt-2 text-sm">
              {getTournamentStatusLabel(item.status, item.startsAt !== null)}
            </p>
            <TournamentSchedule schedule={item} />
            <p className="mt-3 text-sm">
              Joined: <LocalTimestamp value={item.joinedAt} />
            </p>
            {!item.completedAt && item.status === "completed" && (
              <p className="mt-1 text-sm">
                Completed: <LocalTimestamp value={item.completedAt} />
              </p>
            )}
            <dl className="mt-4 flex flex-wrap gap-5 text-sm">
              {item.rank != null && (
                <div>
                  <dt className="text-(--app-text-soft)">Rank</dt>
                  <dd className="font-semibold">#{item.rank}</dd>
                </div>
              )}
              {(
                (item.format === "shared_problem_set"
                  ? [
                      ["Solved", item.solved ?? "—"],
                      ["Penalty", formatContestPenalty(item.penaltySeconds)],
                    ]
                  : [
                      ["Played", item.played],
                      ["Wins", item.wins],
                      ["Draws", item.draws],
                      ["Points", item.points],
                    ]) as [string, string | number][]
              ).map(([label, count]) => (
                <div key={label}>
                  <dt className="text-(--app-text-soft)">{label}</dt>
                  <dd className="font-semibold">{count}</dd>
                </div>
              ))}
            </dl>
            <dl className="mt-3 text-sm">
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-(--app-text-soft)">Contest rating:</dt>
                <dd>
                  <ContestRatingChange {...item} />
                </dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
      {page.nextCursor && (
        <Button
          className="mt-5"
          variant="secondary"
          disabled={loading}
          onClick={() => void loadMore()}
        >
          {loading ? "Loading…" : "Load more history"}
        </Button>
      )}
    </section>
  );
}

export function TournamentHistory() {
  const { viewer } = useViewerSession();
  return viewer ? <ParticipationHistory key={viewer.id} /> : null;
}
