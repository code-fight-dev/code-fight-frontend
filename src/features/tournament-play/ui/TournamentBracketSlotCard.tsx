import type { TournamentBracketSlot, TournamentFixture } from "@/entities/tournament";
import { Check, Trophy } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import { getBracketRoundLabel, getBracketRounds } from "../model/bracketPresentation";
import { BracketMatchStatus } from "./BracketMatchStatus";
import { LocalTimestamp } from "@/shared/ui/LocalTimestamp";
import { TournamentMatchActions } from "./TournamentMatchActions";
import type { ComponentProps } from "react";

export function TournamentBracketSlotCard({
  slot,
  slots,
  fixture,
  schedulingOpen,
  actions,
  onSelectRound,
}: {
  slot: TournamentBracketSlot;
  slots: TournamentBracketSlot[];
  fixture?: TournamentFixture;
  schedulingOpen: boolean;
  actions: Omit<
    ComponentProps<typeof TournamentMatchActions>,
    "fixture" | "canSchedule" | "scheduleLabel"
  > & { canManage: boolean };
  onSelectRound: (round: number) => void;
}) {
  const destination = slots.find((item) => item.id === slot.nextSlotId);
  const rounds = getBracketRounds(slots);
  const final = slot.round === rounds.at(-1);
  return (
    <article
      id={`bracket-slot-${slot.id}`}
      data-bracket-slot-id={slot.id}
      data-final={final || undefined}
      aria-label={`Round ${slot.round}, match ${slot.position}`}
      className={cn(
        "tournament-card relative z-1 grid min-w-0 scroll-mt-52 gap-3 rounded-xl border p-4",
        final
          ? "border-(--app-tournament-gold)"
          : "border-(--app-control-secondary-border)",
      )}
    >
      <header className="flex flex-wrap justify-between gap-2 text-sm">
        <h4 className="inline-flex items-center gap-2 font-semibold">
          {final && (
            <Trophy aria-hidden="true" className="h-4 w-4 text-(--app-tournament-gold)" />
          )}
          Match {slot.position}
        </h4>
        <BracketMatchStatus status={slot.status} />
      </header>
      <ol className="grid min-w-0 gap-2">
        {([1, 2] as const).map((side) => {
          const playerId = side === 1 ? slot.player1Id : slot.player2Id;
          const player = side === 1 ? slot.player1 : slot.player2;
          const source = slots.find(
            (item) => item.nextSlotId === slot.id && item.nextSlotSide === side,
          );
          return (
            <li
              key={side}
              data-bracket-side={side}
              className={cn(
                "min-w-0 rounded-lg border px-3 py-2 text-sm wrap-anywhere",
                playerId !== null && playerId === slot.winnerId
                  ? "border-(--app-option-active-border) bg-(--app-accent-soft-bg) font-semibold text-(--app-text-strong)"
                  : "border-transparent bg-(--app-option-bg)",
              )}
            >
              {player ??
                (slot.status === "bye" ? (
                  "BYE"
                ) : source ? (
                  <a
                    className="underline"
                    href={`#${encodeURIComponent(`bracket-slot-${source.id}`)}`}
                    onClick={() => onSelectRound(source.round)}
                  >
                    Winner of {getBracketRoundLabel(source.round, rounds)}, match{" "}
                    {source.position}
                  </a>
                ) : (
                  "Open position"
                ))}
              {playerId !== null && playerId === slot.winnerId && (
                <span className="ml-2 inline-flex items-center gap-1 text-xs text-(--app-accent-text)">
                  <Check aria-hidden="true" className="h-4 w-4" />
                  Winner
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {fixture?.readyDeadlineAt && slot.status === "pending" && (
        <p className="text-sm">
          Ready by <LocalTimestamp value={fixture.readyDeadlineAt} />
        </p>
      )}
      {fixture && (
        <TournamentMatchActions
          {...actions}
          fixture={fixture}
          canSchedule={
            actions.canManage &&
            schedulingOpen &&
            (slot.status === "ready" || slot.status === "replay_required")
          }
          scheduleLabel={
            slot.status === "replay_required" ? "Schedule replay" : "Activate match"
          }
        />
      )}
      {destination && (
        <a
          className="text-sm underline"
          href={`#${encodeURIComponent(`bracket-slot-${destination.id}`)}`}
          onClick={() => onSelectRound(destination.round)}
        >
          Winner → {getBracketRoundLabel(destination.round, rounds)}, match{" "}
          {destination.position}, side {slot.nextSlotSide}
        </a>
      )}
    </article>
  );
}
