"use client";

import { useViewerSession } from "@/entities/viewer";
import { Button } from "@/shared/ui/Button";
import { usePracticeAnalytics } from "../model/usePracticeAnalytics";
import { ProfileSection } from "./ProfileSection";
import { PracticeSummary } from "./practice/PracticeSummary";
import { PracticeSubmissionHistory } from "./practice/PracticeSubmissionHistory";

function PracticeAnalyticsContent({ profileId }: { profileId: string }) {
  const { summary, history, accessError, retrySummary, loadMore } =
    usePracticeAnalytics(profileId);
  return (
    <ProfileSection
      title="Practice analytics"
      description="All-time practice progress. Duel and contest submissions are excluded."
    >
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
          <div aria-busy={summary.loading}>
            {summary.loading && <p role="status">Loading practice summary…</p>}
            {summary.error && (
              <div role="alert" className="mb-4">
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
            {summary.data && <PracticeSummary summary={summary.data} />}
          </div>
          <section
            aria-labelledby="practice-submissions-title"
            aria-busy={history.loading}
            className="mt-8 border-t border-white/10 pt-6"
          >
            <h3 id="practice-submissions-title" className="mb-4 text-lg font-semibold">
              Practice submission history
            </h3>
            {history.loading && (
              <p role="status" className="mb-3">
                Loading practice submissions…
              </p>
            )}
            {history.error && (
              <div role="alert" className="mb-4">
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
            {history.data && <PracticeSubmissionHistory items={history.data.items} />}
            {history.data?.nextCursor && !history.error && (
              <Button
                variant="secondary"
                className="mt-4"
                disabled={history.loading}
                onClick={() => void loadMore()}
              >
                Load more submissions
              </Button>
            )}
          </section>
        </>
      )}
    </ProfileSection>
  );
}

export function PracticeAnalytics({ profileId }: { profileId: string }) {
  const { viewer, isLoading, isSigningOut } = useViewerSession();
  if (isLoading || isSigningOut || viewer?.id !== profileId) return null;
  return <PracticeAnalyticsContent key={viewer.id} profileId={profileId} />;
}
