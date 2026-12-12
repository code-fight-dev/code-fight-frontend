"use client";

import Link from "next/link";
import { useViewerSession } from "@/entities/viewer";
import { TournamentSchedule } from "@/entities/tournament/ui/TournamentSchedule";
import { ContestRatingChange } from "@/entities/tournament/ui/ContestRatingChange";
import { getTournamentStatusLabel, formatContestPenalty } from "@/entities/tournament";
import { LocalTimestamp } from "@/shared/ui/LocalTimestamp";
import { Button } from "@/shared/ui/Button";
import { useTournamentHistory } from "./model/useTournamentHistory";

export function TournamentHistoryPanel({
  history,
  compact = false,
  onViewAll,
  emptyMessage = "You have not joined any tournaments yet.",
}: {
  history: ReturnType<typeof useTournamentHistory>;
  compact?: boolean;
  onViewAll?: () => void;
  emptyMessage?: string;
}) {
  const { page, loading, error, retry, loadMore } = history;
  return (
    <section
      className="tournament-section min-w-0"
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
      {!loading && !error && !page.items.length && <p>{emptyMessage}</p>}
      <ul className="grid min-w-0 divide-y divide-(--app-control-secondary-border)">
        {(compact ? page.items.slice(0, 3) : page.items).map((item) => (
          <li
            key={item.tournamentId}
            className="grid min-w-0 gap-4 py-5 first:pt-0 md:grid-cols-[minmax(0,1fr)_auto]"
          >
            <div className="min-w-0">
              <Link
                href={`/tournaments/${item.tournamentId}`}
                prefetch={false}
                className="tournament-focus text-base font-semibold wrap-anywhere hover:underline"
              >
                {item.title}
              </Link>
              <p className="mt-1 text-xs text-(--app-text-muted)">
                {getTournamentStatusLabel(item.status, item.startsAt !== null)}
              </p>
              <details className="mt-2 text-xs text-(--app-text-muted)">
                <summary className="tournament-focus w-fit cursor-pointer py-1">
                  Schedule and participation dates
                </summary>
                <TournamentSchedule schedule={item} />
                <p className="mt-3 text-sm">
                  Joined: <LocalTimestamp value={item.joinedAt} />
                </p>
                {!item.completedAt && item.status === "completed" && (
                  <p className="mt-1 text-sm">
                    Completed: <LocalTimestamp value={item.completedAt} />
                  </p>
                )}
              </details>
            </div>
            <div>
              <dl className="flex flex-wrap gap-x-5 gap-y-3 text-sm">
                {item.rank != null && (
                  <div>
                    <dt className="text-(--app-text-muted)">Rank</dt>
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
                    <dt className="text-(--app-text-muted)">{label}</dt>
                    <dd className="font-semibold">{count}</dd>
                  </div>
                ))}
              </dl>
              <dl className="mt-3 text-sm">
                <div className="flex flex-wrap gap-x-2">
                  <dt className="text-(--app-text-muted)">Contest rating:</dt>
                  <dd>
                    <ContestRatingChange {...item} />
                  </dd>
                </div>
              </dl>
            </div>
          </li>
        ))}
      </ul>
      {compact && onViewAll && page.items.length > 0 && (
        <Button variant="secondary" className="mt-4" onClick={onViewAll}>
          View all participation
        </Button>
      )}
      {!compact && page.nextCursor && (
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

function ParticipationHistory() {
  const history = useTournamentHistory();
  return <TournamentHistoryPanel history={history} />;
}

export function TournamentHistory() {
  const { viewer } = useViewerSession();
  return viewer ? <ParticipationHistory key={viewer.id} /> : null;
}
