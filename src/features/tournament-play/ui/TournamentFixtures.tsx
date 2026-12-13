import type { TournamentFixture, TournamentStatus } from "@/entities/tournament";
import { getFixtureStatusLabel } from "@/entities/tournament";
import { LocalTimestamp } from "@/shared/ui/LocalTimestamp";
import { TournamentMatchActions } from "./TournamentMatchActions";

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
    <section id="matches" className="tournament-section min-w-0">
      <h2 className="mb-4 text-xl font-semibold">Matches</h2>
      <ul className="grid gap-3">
        {fixtures.map((fixture) => {
          const participant =
            username === fixture.player1 || username === fixture.player2;
          return (
            <li
              key={fixture.id}
              className="tournament-card flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl p-4"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold wrap-anywhere">
                  {fixture.player1} vs {fixture.player2}
                </p>
                <p className="mt-1 text-sm">{getFixtureStatusLabel(fixture.status)}</p>
                {fixture.readyDeadlineAt && (
                  <p className="mt-2 text-sm">
                    Ready by <LocalTimestamp value={fixture.readyDeadlineAt} />
                  </p>
                )}
              </div>
              <TournamentMatchActions
                fixture={fixture}
                status={status}
                participant={participant}
                canSchedule={
                  canManage &&
                  (fixture.status === "unscheduled" || fixture.status === "cancelled")
                }
                busy={busy}
                confirmedMatches={confirmedMatches}
                onSchedule={onSchedule}
                onReady={onReady}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
