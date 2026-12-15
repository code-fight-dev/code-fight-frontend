"use client";

import Link from "next/link";
import type { LeaderboardEntry, LeaderboardPage } from "@/entities/leaderboard";
import { useLeaderboardNavigation } from "@/features/leaderboard-navigation";
import { AmbientGrid } from "@/shared/ui/AmbientGrid";
import { Container } from "@/shared/ui/Container";
import { LeaderboardHero } from "@/widgets/leaderboard-hero";
import { LeaderboardPodium } from "@/widgets/leaderboard-podium";
import { LeaderboardRanking } from "@/widgets/leaderboard-ranking";

type Props = {
  page: LeaderboardPage;
  podiumItems: LeaderboardEntry[];
};

export function LeaderboardPageView({ page, podiumItems }: Props) {
  const {
    query,
    visibleItems,
    page: currentPage,
    totalPages,
    setQuery,
    goToEntry,
    goToPrevPage,
    goToNextPage,
    canGoPrevPage,
    canGoNextPage,
  } = useLeaderboardNavigation({
    items: page.items,
    viewerRank: page.viewerRank,
    pageSize: page.limit,
    pageOffset: page.offset,
    totalItems: page.total,
  });

  const contest = page.mode === "contest";
  const unavailable = contest && page.stats?.ratedContests === undefined;
  const viewerUserId = page.viewerRank?.userId ?? null;

  return (
    <section className="relative min-h-[calc(100vh-6rem)] overflow-hidden py-10 sm:py-14 lg:py-20">
      <AmbientGrid className="opacity-45" />

      <div
        aria-hidden
        className="app-motion-decorative pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,transparent,rgba(8,12,24,0.14)_100%)]"
      />

      <Container className="relative">
        <div className="mx-auto w-full" style={{ maxWidth: "1440px" }}>
          <div className="grid gap-7">
            <nav
              aria-label="Leaderboard type"
              className="flex gap-2 px-1 sm:px-2 lg:px-3"
            >
              {(["global", "contest"] as const).map((mode) => {
                const active = (mode === "contest") === contest;
                return (
                  <Link
                    key={mode}
                    href={`/leaderboard?mode=${mode}&pageSize=${page.limit}`}
                    aria-current={active ? "page" : undefined}
                    className={`app-segment rounded-xl px-5 py-2.5 text-sm font-semibold ${active ? "app-segment-active" : ""}`}
                  >
                    {mode === "contest" ? "Contest" : "Duel"}
                  </Link>
                );
              })}
            </nav>
            {unavailable ? (
              <p role="status">Contest rankings are currently unavailable.</p>
            ) : (
              <>
                <LeaderboardHero
                  contest={contest}
                  stats={page.stats}
                  totalPlayers={page.total}
                />
                {contest && !page.total ? (
                  <p className="px-3 text-(--app-text-muted)">
                    Rankings will appear after the first rated contest.
                  </p>
                ) : (
                  <>
                    <LeaderboardPodium contest={contest} items={podiumItems} />
                    <LeaderboardRanking
                      contest={contest}
                      items={visibleItems}
                      viewerRank={page.viewerRank}
                      viewerUserId={viewerUserId}
                      query={query}
                      totalCount={page.total}
                      loadedCount={page.items.length}
                      currentPage={currentPage}
                      totalPages={totalPages}
                      setQuery={setQuery}
                      goToPrevPage={goToPrevPage}
                      goToNextPage={goToNextPage}
                      canGoPrevPage={canGoPrevPage}
                      canGoNextPage={canGoNextPage}
                      goToEntry={goToEntry}
                    />
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </Container>
    </section>
  );
}
