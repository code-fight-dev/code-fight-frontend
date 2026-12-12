import { CircleSlash, Trophy } from "lucide-react";
import type { TournamentBracket, TournamentStanding } from "@/entities/tournament";

export function TournamentChampion({
  bracket,
  standings,
}: {
  bracket: TournamentBracket;
  standings: TournamentStanding[];
}) {
  const champion = standings.find((entry) => entry.userId === bracket.championId);
  return bracket.championId ? (
    <div
      role="status"
      className="mb-5 flex items-center gap-4 rounded-xl border border-(--app-tournament-gold) bg-(--app-option-bg) p-4"
    >
      <Trophy
        aria-hidden="true"
        className="h-8 w-8 shrink-0 text-(--app-tournament-gold)"
      />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-(--app-tournament-gold)">Champion</p>
        <p className="mt-1 text-xl font-semibold wrap-anywhere text-(--app-text-strong)">
          {champion?.username ?? bracket.championId}
        </p>
      </div>
    </div>
  ) : (
    <div
      role="status"
      className="mb-5 flex items-center gap-3 rounded-xl border border-(--app-control-secondary-border) bg-(--app-option-bg) p-4"
    >
      <CircleSlash
        aria-hidden="true"
        className="h-6 w-6 shrink-0 text-(--app-text-muted)"
      />
      <div>
        <p className="font-semibold text-(--app-text-strong)">No champion</p>
        <p className="mt-1 text-sm text-(--app-text-muted)">
          Tournament completed without a champion.
        </p>
      </div>
    </div>
  );
}
