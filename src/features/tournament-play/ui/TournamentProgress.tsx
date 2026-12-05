import type { TournamentStanding } from "@/entities/tournament";
import { formatContestPenalty } from "@/entities/tournament";
import { ContestRatingChange } from "@/entities/tournament/ui/ContestRatingChange";

export function TournamentProgress({
  entry,
  shared,
  completed,
  title,
}: {
  entry: TournamentStanding;
  shared: boolean;
  completed: boolean;
  title?: string;
}) {
  const metrics = shared
    ? [
        ["Solved", entry.solved ?? "—"],
        ["Penalty", formatContestPenalty(entry.penaltySeconds)],
        ["Judged submissions", entry.judgedSubmissions ?? "—"],
      ]
    : [
        ["Played", entry.played],
        ["Wins", entry.wins],
        ["Draws", entry.draws],
        ["Points", entry.points],
      ];
  return (
    <section
      aria-label={title ?? "Your tournament progress"}
      className="tournament-card rounded-xl p-4 sm:p-5"
    >
      <h2 className="mb-4 text-sm font-semibold">
        {title ?? (completed ? "Your final result" : "Your progress")}
      </h2>
      <dl className="flex flex-wrap gap-x-8 gap-y-4">
        {entry.rank != null && (
          <div>
            <dt className="text-xs text-(--app-text-muted)">
              {completed ? "Final rank" : "Current rank"}
            </dt>
            <dd className="mt-1 text-xl font-semibold">#{entry.rank}</dd>
          </div>
        )}
        {metrics.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-(--app-text-muted)">{label}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
        {completed && (
          <div>
            <dt className="text-xs text-(--app-text-muted)">Contest rating</dt>
            <dd className="mt-1 text-sm">
              <ContestRatingChange {...entry} />
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
