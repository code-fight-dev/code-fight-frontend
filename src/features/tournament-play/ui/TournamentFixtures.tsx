import Link from "next/link";
import type { TournamentFixture, TournamentStatus } from "@/entities/tournament";
import { getFixtureStatusLabel } from "@/entities/tournament";
import { Button } from "@/shared/ui/Button";
import { LocalTimestamp } from "@/shared/ui/LocalTimestamp";

type Props = {
  fixtures: TournamentFixture[];
  status: TournamentStatus;
  username?: string;
  canManage: boolean;
  busy: boolean;
  confirmedMatches: string[];
  onSchedule: (fixtureId: string) => void;
  onReady: (matchId: string) => void;
};

export function TournamentFixtures({
  fixtures,
  status,
  username,
  canManage,
  busy,
  confirmedMatches,
  onSchedule,
  onReady,
}: Props) {
  if (!fixtures.length) return null;
  return (
    <section>
      <h2 className="mb-4 text-xl font-semibold">Matches</h2>
      <ul className="grid gap-3">
        {fixtures.map((fixture) => {
          const participant =
            username === fixture.player1 || username === fixture.player2;
          const active =
            status === "running" &&
            (fixture.status === "pending" || fixture.status === "running");
          const confirmed =
            fixture.matchId !== null && confirmedMatches.includes(fixture.matchId);
          return (
            <li
              key={fixture.id}
              className="app-surface flex flex-wrap items-center justify-between gap-3 rounded-xl p-4"
            >
              <div>
                <p>
                  {fixture.player1} vs {fixture.player2}
                </p>
                <p className="mt-1 text-sm">{getFixtureStatusLabel(fixture.status)}</p>
                {fixture.readyDeadlineAt && (
                  <p className="mt-2 text-sm">
                    Ready by <LocalTimestamp value={fixture.readyDeadlineAt} />
                  </p>
                )}
              </div>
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
                {canManage &&
                  status === "running" &&
                  (fixture.status === "unscheduled" ||
                    fixture.status === "cancelled") && (
                    <Button disabled={busy} onClick={() => onSchedule(fixture.id)}>
                      Activate match
                    </Button>
                  )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
