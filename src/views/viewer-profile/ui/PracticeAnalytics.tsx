"use client";

import { useState } from "react";
import { ChartNoAxesColumn, ChevronDown, CodeXml, History } from "lucide-react";
import { useViewerSession } from "@/entities/viewer";
import { Button } from "@/shared/ui/Button";
import { usePracticeAnalytics } from "../model/usePracticeAnalytics";
import { PracticeSummary, PracticeTotals } from "./practice/PracticeSummary";
import { PracticeSubmissionHistory } from "./practice/PracticeSubmissionHistory";

const panels = [
  { id: "breakdown", label: "Breakdown", icon: ChartNoAxesColumn },
  { id: "history", label: "History", icon: History },
] as const;

function PracticeAnalyticsContent({ profileId }: { profileId: string }) {
  const { summary, history, accessError, retrySummary, loadMore } =
    usePracticeAnalytics(profileId);
  const [panel, setPanel] = useState<(typeof panels)[number]["id"] | null>(null);
  const totals = summary.data?.totals;
  const solvedPercent = totals?.attemptedTasks
    ? Math.round((100 * totals.solvedTasks) / totals.attemptedTasks)
    : null;

  return (
    <section className="app-shell-card profile-card-solid rounded-[26px] p-4 text-(--app-text-strong) sm:px-6 sm:py-5">
      <div className="grid items-center gap-4 sm:grid-cols-[1fr_auto] lg:grid-cols-[auto_1fr_auto]">
        <div className="flex items-center gap-3">
          <div
            aria-hidden
            className="relative grid size-11 shrink-0 place-items-center text-(--app-accent-text)"
          >
            <svg
              viewBox="0 0 44 44"
              className="absolute inset-0 -rotate-90 fill-none stroke-current"
              strokeWidth="3"
            >
              <circle cx="22" cy="22" r="20" opacity=".16" />
              {!!solvedPercent && (
                <circle
                  cx="22"
                  cy="22"
                  r="20"
                  pathLength="100"
                  strokeDasharray={`${solvedPercent} 100`}
                  strokeLinecap="round"
                />
              )}
            </svg>
            <CodeXml size={20} />
          </div>
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.04em] sm:text-xl">
              Practice analytics
            </h2>
            <p className="text-xs text-(--app-text-muted) sm:text-sm">
              {totals?.submissions === 0 ? (
                "No practice attempts yet."
              ) : (
                <>All time{solvedPercent !== null && ` · ${solvedPercent}% solved`}</>
              )}
              <span className="sr-only"> Duel and contest submissions are excluded.</span>
            </p>
          </div>
        </div>
        {accessError ? (
          <div role="alert">
            <p>
              {accessError === 401
                ? "Sign in again to view your practice analytics."
                : "Practice analytics are unavailable for this session."}
            </p>
            {accessError === 401 && (
              <Button href="/signin" variant="secondary" className="mt-3">
                Sign in
              </Button>
            )}
          </div>
        ) : (
          <>
            <div
              aria-busy={summary.loading}
              className="min-w-0 text-center text-sm sm:col-span-2 sm:row-start-2 lg:col-span-1 lg:col-start-2 lg:row-start-1"
            >
              {summary.loading && <p role="status">Loading practice summary…</p>}
              {summary.error && (
                <div role="alert">
                  <p>Could not load practice summary. {summary.error}</p>
                  <Button
                    variant="secondary"
                    className="mt-3"
                    onClick={() => void retrySummary()}
                  >
                    Retry summary
                  </Button>
                </div>
              )}
              {totals && <PracticeTotals totals={totals} />}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              {panels.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-expanded={panel === id}
                  aria-controls={`practice-${id}`}
                  disabled={id === "breakdown" && !totals}
                  onClick={() => setPanel(panel === id ? null : id)}
                  className="group flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-(--app-control-secondary-border) px-2 text-[13px] font-medium text-(--app-control-secondary-text) transition-colors hover:bg-(--app-accent-soft-bg) focus-visible:outline-2 focus-visible:outline-(--app-accent-text) disabled:opacity-50 aria-expanded:border-(--app-accent-text) aria-expanded:bg-(--app-accent-soft-bg) aria-expanded:text-(--app-accent-text) sm:px-3"
                >
                  <Icon aria-hidden className="hidden min-[360px]:block" size={16} />
                  {label}
                  <ChevronDown
                    aria-hidden
                    size={14}
                    className="group-aria-expanded:rotate-180"
                  />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      {!accessError && (
        <>
          <div
            id="practice-breakdown"
            hidden={panel !== "breakdown"}
            className="mt-4 max-h-[65vh] overflow-y-auto border-t border-(--app-control-secondary-border) pt-5"
          >
            {panel === "breakdown" && summary.data && (
              <PracticeSummary summary={summary.data} />
            )}
          </div>
          <section
            id="practice-history"
            hidden={panel !== "history"}
            aria-label="Practice submission history"
            aria-busy={history.loading}
            className="mt-4 max-h-[min(25rem,55vh)] overflow-y-auto border-t border-(--app-control-secondary-border) pt-2 pr-2"
          >
            {panel === "history" && (
              <>
                {history.data && <PracticeSubmissionHistory items={history.data.items} />}
                {history.loading && <p role="status">Loading practice submissions…</p>}
                {history.error && (
                  <div role="alert">
                    <p>Could not load practice submissions. {history.error}</p>
                    <Button
                      variant="secondary"
                      className="mt-3"
                      onClick={() => void loadMore()}
                    >
                      Retry history
                    </Button>
                  </div>
                )}
                {history.data?.nextCursor && !history.error && (
                  <Button
                    variant="secondary"
                    className="mt-2"
                    disabled={history.loading}
                    onClick={() => void loadMore()}
                  >
                    Load more submissions
                  </Button>
                )}
              </>
            )}
          </section>
        </>
      )}
    </section>
  );
}

export function PracticeAnalytics({ profileId }: { profileId: string }) {
  const { viewer, isLoading, isSigningOut } = useViewerSession();
  if (isLoading || isSigningOut || viewer?.id !== profileId) return null;
  return <PracticeAnalyticsContent key={viewer.id} profileId={profileId} />;
}
