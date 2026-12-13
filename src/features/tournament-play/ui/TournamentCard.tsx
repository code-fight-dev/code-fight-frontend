import Link from "next/link";
import { ArrowUpRight, Check } from "lucide-react";
import { useId } from "react";
import type { PublishedTournament } from "@/entities/tournament";
import { LocalTimestamp } from "@/shared/ui/LocalTimestamp";
import { cn } from "@/shared/lib/cn";
import { TournamentFormatLabel, TournamentStatusBadge } from "./TournamentMeta";

export function TournamentCard({
  tournament,
  participating = false,
  featured = false,
}: {
  tournament: Pick<
    PublishedTournament,
    "id" | "title" | "status" | "format" | "startsAt" | "endsAt" | "completedAt"
  > & { description?: string };
  participating?: boolean;
  featured?: boolean;
}) {
  const titleId = useId();
  const href = `/tournaments/${encodeURIComponent(tournament.id)}`;
  return (
    <article
      aria-labelledby={titleId}
      className={cn(
        "tournament-card flex min-w-0 flex-col gap-4 rounded-2xl p-5 sm:p-6",
        featured ? "tournament-card-featured" : "h-full",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TournamentStatusBadge
          status={tournament.status}
          scheduled={!!tournament.startsAt}
        />
        <TournamentFormatLabel format={tournament.format} />
      </div>
      <div className="min-w-0">
        <h2
          id={titleId}
          className={cn(
            "font-semibold wrap-anywhere text-(--app-text-strong)",
            featured ? "text-2xl sm:text-3xl" : "text-lg",
          )}
        >
          <Link href={href} prefetch={false} className="tournament-focus hover:underline">
            {tournament.title}
          </Link>
        </h2>
        {tournament.description && (
          <p className="mt-2 line-clamp-2 text-sm leading-6 text-(--app-text-muted)">
            {tournament.description}
          </p>
        )}
      </div>
      <div className="mt-auto flex flex-wrap items-end justify-between gap-4 border-t border-(--app-control-secondary-border) pt-4">
        <div className="min-w-0 text-sm">
          <p className="mb-1 text-xs text-(--app-text-muted)">
            {tournament.status === "completed"
              ? "Completed"
              : tournament.status === "running"
                ? "Scheduled end"
                : "Scheduled start"}
          </p>
          {(
            tournament.status === "completed"
              ? tournament.completedAt
              : tournament.status === "running"
                ? tournament.endsAt
                : tournament.startsAt
          ) ? (
            <LocalTimestamp
              value={
                tournament.status === "completed"
                  ? tournament.completedAt
                  : tournament.status === "running"
                    ? tournament.endsAt
                    : tournament.startsAt
              }
            />
          ) : (
            <span>Manual schedule</span>
          )}
        </div>
        <Link
          href={href}
          prefetch={false}
          aria-label={`${tournament.status === "completed" ? "View results" : tournament.status === "running" ? "Open contest" : "View registration"}: ${tournament.title}`}
          className="tournament-focus inline-flex items-center gap-1.5 text-sm font-semibold text-(--app-accent-text)"
        >
          {tournament.status === "completed"
            ? "View results"
            : tournament.status === "running"
              ? "Open contest"
              : "View registration"}
          <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      </div>
      {participating && (
        <p className="flex items-center gap-1.5 text-xs text-(--app-text-muted)">
          <Check aria-hidden="true" className="h-3.5 w-3.5" />
          Your participation is recorded
        </p>
      )}
    </article>
  );
}
