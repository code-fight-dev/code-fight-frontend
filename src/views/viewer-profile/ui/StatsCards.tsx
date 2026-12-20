import { Flame, Medal, Hourglass, TrendingUp, Trophy } from "lucide-react";
import type { ViewerProfile, ViewerProfileStats } from "@/entities/viewer";
import {
  formatDurationFromSeconds,
  formatInteger,
  formatPercent,
} from "@/views/viewer-profile/model/format";

type Props = {
  stats: ViewerProfileStats;
  contest?: ViewerProfile["contest"];
};

export function StatsCards({ stats, contest }: Props) {
  const missingContestData = contest === undefined;
  const cards = [
    {
      key: "elo-rating",
      label: "Duel rating",
      value: formatInteger(stats.eloRating),
      meta: "Rated duel ladder",
      icon: TrendingUp,
    },
    {
      key: "contest-rating",
      label: "Contest rating",
      value: contest
        ? formatInteger(contest.rating)
        : missingContestData
          ? "—"
          : "Unrated",
      meta: contest
        ? `${formatInteger(contest.played)} ${contest.played === 1 ? "contest" : "contests"} · ${formatInteger(contest.wins)} ${contest.wins === 1 ? "win" : "wins"}${contest.bestPlace ? ` · Best #${formatInteger(contest.bestPlace)}` : ""}`
        : missingContestData
          ? "Contest rating currently unavailable"
          : "No rated contests yet",
      icon: Medal,
    },
    {
      key: "winrate",
      label: "Rated Winrate",
      value: formatPercent(stats.winRate),
      meta: `${stats.wins}W / ${stats.losses}L / ${stats.draws}D (rated)`,
      icon: Trophy,
    },
    {
      key: "avg-time",
      label: "Avg Time",
      value: formatDurationFromSeconds(stats.avgSolutionTimeSeconds),
      meta:
        stats.avgSolutionTimeSeconds === null
          ? "Submission timing will appear after solved tasks."
          : "Average across submitted solutions",
      icon: Hourglass,
    },
    {
      key: "streak",
      label: "Streak",
      value: `${stats.maxWinStreak} ${stats.maxWinStreak === 1 ? "Win" : "Wins"}`,
      meta: stats.maxWinStreak === 1 ? "Personal best" : "Personal best",
      icon: Flame,
    },
  ];

  return (
    <div
      id="ratings"
      className="grid scroll-mt-24 grid-cols-2 gap-3 sm:grid-cols-6 xl:grid-cols-5 xl:gap-4"
    >
      {cards.map((card) => {
        const Icon = card.icon;

        return (
          <article
            key={card.key}
            className="app-shell-card-soft profile-card-soft min-w-0 rounded-3xl p-4 last:col-span-2 sm:col-span-2 sm:nth-[-n+2]:col-span-3 xl:col-span-1 xl:p-5 xl:last:col-span-1 xl:nth-[-n+2]:col-span-1"
          >
            <div className="flex items-center justify-between gap-1">
              <div className="font-accent text-[10px] tracking-[0.12em] text-(--app-text-muted) uppercase sm:text-[11px]">
                {card.label}
              </div>
              <span className="hidden size-9 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/6 text-blue-300 sm:inline-flex">
                <Icon className="h-4.5 w-4.5" strokeWidth={1.95} />
              </span>
            </div>

            <div className="mt-3 text-2xl font-semibold tracking-[-0.07em] text-(--app-text-strong) sm:text-[2.05rem]">
              {card.value}
            </div>

            <div className="mt-2 text-xs leading-[1.6] tracking-[-0.02em] text-(--app-text-muted) sm:text-[13px]">
              {card.meta}
            </div>
          </article>
        );
      })}
    </div>
  );
}
