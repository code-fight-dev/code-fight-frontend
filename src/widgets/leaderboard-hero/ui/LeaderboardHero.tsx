import Link from "next/link";
import { formatInteger } from "@/entities/leaderboard";
import type { LeaderboardStats } from "@/entities/leaderboard";

type Props = {
  contest?: boolean;
  stats?: LeaderboardStats;
  totalPlayers: number;
};

function toNonNegativeInteger(value: number) {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

export function LeaderboardHero({ stats, totalPlayers, contest }: Props) {
  const rankedPlayers = stats
    ? toNonNegativeInteger(stats.rankedPlayers)
    : toNonNegativeInteger(totalPlayers);
  const matchesToday = stats ? toNonNegativeInteger(stats.matchesToday) : null;

  const cards = [
    {
      label: "Players",
      value: formatInteger(rankedPlayers),
      meta: contest ? "with a contest rating" : "ranked in global mode",
    },
    contest
      ? {
          label: "Rated contests",
          value: formatInteger(stats?.ratedContests ?? 0),
          meta: "completed tournaments",
        }
      : {
          label: "Matches Today",
          value: matchesToday === null ? "N/A" : formatInteger(matchesToday),
          meta: matchesToday === null ? "stats unavailable" : "live public stats",
        },
  ];

  return (
    <section className="relative">
      <div className="px-1 sm:px-2 lg:px-3">
        <div className="font-accent text-[11px] tracking-[0.22em] text-blue-300 uppercase">
          Leaderboard
        </div>

        <h1 className="mt-3 text-[2.3rem] font-semibold tracking-[-0.075em] text-(--app-text-strong) sm:text-[2.9rem] lg:text-[3.2rem]">
          {contest ? "Contest Ranking" : "Global Ranking"}
        </h1>

        <p className="mt-3 max-w-2xl text-[15px] leading-[1.7] tracking-[-0.03em] text-(--app-text-muted)">
          {contest
            ? "Players are ranked by contest rating. A win is a first-place finish, including ties."
            : "The sharpest minds across the arena. Climb the rating, claim your spot, and push for the top."}
        </p>

        {!contest && (
          <div className="mt-4">
            <Link
              href="/ranking"
              className="inline-flex h-9 items-center rounded-lg border border-white/14 bg-white/5 px-3 text-[12px] font-semibold tracking-[0.14em] text-(--app-text-soft) uppercase transition-colors hover:border-blue-400/30 hover:bg-blue-500/10 hover:text-(--app-text-strong)"
            >
              Rank Guide
            </Link>
          </div>
        )}
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {cards.map((card) => (
          <article
            key={card.label}
            className="rounded-2xl border border-white/10 bg-white/3 px-4 py-3"
          >
            <div className="text-[11px] tracking-[0.2em] text-(--app-text-faint) uppercase">
              {card.label}
            </div>

            <div className="mt-1 text-[1.8rem] font-semibold tracking-[-0.06em] text-(--app-text-strong)">
              {card.value}
            </div>

            <div className="text-[12px] text-(--app-text-muted)">{card.meta}</div>
          </article>
        ))}
      </div>
    </section>
  );
}
