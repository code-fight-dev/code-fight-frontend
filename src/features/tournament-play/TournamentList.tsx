"use client";

import { canOrganizeTournaments, useViewerSession } from "@/entities/viewer";
import { Button } from "@/shared/ui/Button";
import { usePublishedTournaments } from "./model/usePublishedTournaments";
import { useTournamentHistory } from "./model/useTournamentHistory";
import { TournamentHub } from "./ui/TournamentHub";
import type { PublishedTournament } from "@/entities/tournament";

function PersonalTournamentHub({ items }: { items: PublishedTournament[] }) {
  const history = useTournamentHistory();
  return <TournamentHub items={items} history={history} />;
}

export function TournamentList() {
  const { viewer } = useViewerSession();
  const { items, loading, error, refresh } = usePublishedTournaments();
  return (
    <div className="grid min-w-0 gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm leading-6 text-(--app-text-muted)">
          Find your next competition, pick up a contest in progress, and revisit your
          results.
        </p>
        {viewer && canOrganizeTournaments(viewer.role) && (
          <Button href="/organizer/tournaments" variant="secondary">
            Manage drafts
          </Button>
        )}
      </div>
      {error && (
        <div role="alert" className="tournament-notice rounded-xl p-4">
          <p>{error}</p>
          <Button
            variant="secondary"
            disabled={loading}
            className="mt-3"
            onClick={() => void refresh()}
          >
            Retry tournaments
          </Button>
        </div>
      )}
      {items === null ? (
        !error && <p role="status">Loading tournaments…</p>
      ) : items.length === 0 ? (
        <>
          <div className="tournament-card rounded-xl p-6">
            <h2 className="text-lg font-semibold">No tournaments have been published.</h2>
            <p className="mt-2 text-sm text-(--app-text-muted)">
              New competitions will appear here when an organizer opens registration.
            </p>
          </div>
          {viewer && <PersonalTournamentHub key={viewer.id} items={items} />}
        </>
      ) : viewer ? (
        <PersonalTournamentHub key={viewer.id} items={items} />
      ) : (
        <TournamentHub items={items} />
      )}
    </div>
  );
}
