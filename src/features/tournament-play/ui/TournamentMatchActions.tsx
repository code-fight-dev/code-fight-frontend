import Link from "next/link";
import type { TournamentFixture, TournamentStatus } from "@/entities/tournament";
import { Button } from "@/shared/ui/Button";

export function TournamentMatchActions({
  fixture,
  status,
  participant,
  canSchedule,
  busy,
  confirmedMatches,
  onSchedule,
  onReady,
  scheduleLabel = "Activate match",
}: {
  fixture: TournamentFixture;
  status: TournamentStatus;
  participant: boolean;
  canSchedule: boolean;
  busy: boolean;
  confirmedMatches: string[];
  onSchedule: (fixtureId: string) => void;
  onReady: (matchId: string) => void;
  scheduleLabel?: string;
}) {
  const active =
    status === "running" &&
    (fixture.status === "pending" || fixture.status === "running");
  const confirmed =
    fixture.matchId !== null && confirmedMatches.includes(fixture.matchId);
  return (
    <div className="flex flex-wrap items-center gap-3">
      {participant && active && fixture.matchId && (
        <>
          {fixture.status === "pending" && (
            <Button
              disabled={busy || confirmed}
              onClick={() => onReady(fixture.matchId!)}
            >
              {confirmed ? "Readiness confirmed" : "Confirm readiness"}
            </Button>
          )}
          <Link href={`/arena/match/${fixture.matchId}`} className="underline">
            Open match
          </Link>
        </>
      )}
      {canSchedule && status === "running" && (
        <Button disabled={busy} onClick={() => onSchedule(fixture.id)}>
          {scheduleLabel}
        </Button>
      )}
      {participant &&
        status === "completed" &&
        fixture.matchId &&
        (fixture.status === "finished" || fixture.status === "cancelled") && (
          <Link
            href={`/arena/replay/${encodeURIComponent(fixture.matchId)}`}
            className="tournament-focus inline-flex min-h-10 items-center text-sm font-semibold text-(--app-accent-text)"
          >
            View replay
          </Link>
        )}
    </div>
  );
}
