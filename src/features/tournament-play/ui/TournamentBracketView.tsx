"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type {
  TournamentBracket,
  TournamentFixture,
  TournamentStanding,
  TournamentStatus,
} from "@/entities/tournament";
import { cn } from "@/shared/lib/cn";
import {
  getBracketRounds,
  getBracketRoundLabel,
  getInitialBracketRound,
  getBracketRoundForHash,
} from "../model/bracketPresentation";
import { BracketConnections } from "./BracketConnections";
import { TournamentBracketSlotCard } from "./TournamentBracketSlotCard";
import { TournamentChampion } from "./TournamentChampion";

type Props = {
  bracket: TournamentBracket;
  fixtures: TournamentFixture[];
  standings: TournamentStanding[];
  status: TournamentStatus;
  viewerId?: string;
  canManage: boolean;
  busy: boolean;
  confirmedMatches: string[];
  onSchedule: (fixtureId: string) => void;
  onReady: (matchId: string) => void;
};

function BracketRounds({
  bracket,
  fixtures,
  status,
  viewerId,
  canManage,
  busy,
  confirmedMatches,
  onSchedule,
  onReady,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const roundSelectId = useId();
  const rounds = getBracketRounds(bracket.slots);
  const lastHash = useRef<string | null>(null);
  const [selectedRound, setSelectedRound] = useState(
    () =>
      (typeof window !== "undefined"
        ? getBracketRoundForHash(bracket.slots, window.location.hash)
        : undefined) ?? getInitialBracketRound(bracket.slots, status, viewerId),
  );
  useEffect(() => {
    const selectLinkedRound = () => {
      const hash = window.location.hash;
      if (hash === lastHash.current) return;
      lastHash.current = hash;
      const linked = getBracketRoundForHash(bracket.slots, hash);
      if (linked !== undefined) setSelectedRound(linked);
    };
    selectLinkedRound();
    window.addEventListener("hashchange", selectLinkedRound);
    return () => window.removeEventListener("hashchange", selectLinkedRound);
  }, [bracket.slots]);
  const currentRound = rounds.includes(selectedRound) ? selectedRound : rounds[0];
  const minWidth = `${rounds.length * 18 - 2}rem`;
  return (
    <>
      <div className="mb-4 grid gap-2 text-sm font-medium lg:hidden">
        <label htmlFor={roundSelectId}>Round</label>
        <select
          id={roundSelectId}
          value={currentRound}
          onChange={(event) => setSelectedRound(Number(event.target.value))}
          className="w-full rounded-xl border border-(--app-control-secondary-border) bg-(--app-control-secondary-bg) px-3 py-2 text-(--app-text-strong)"
        >
          {rounds.map((round) => (
            <option key={round} value={round}>
              {getBracketRoundLabel(round, rounds)}
            </option>
          ))}
        </select>
      </div>
      <div className="overflow-x-auto rounded-xl">
        <div
          ref={container}
          className="relative grid gap-8 lg:min-w-(--bracket-min-width) lg:auto-cols-[minmax(16rem,1fr)] lg:grid-flow-col"
          style={{ "--bracket-min-width": minWidth } as CSSProperties}
        >
          <BracketConnections container={container} slots={bracket.slots} />
          {rounds.map((round) => (
            <section
              key={round}
              aria-label={getBracketRoundLabel(round, rounds)}
              className={cn(
                "min-w-0 flex-col gap-4 lg:flex",
                round === currentRound ? "flex" : "hidden",
              )}
            >
              <h3 className="font-semibold text-(--app-text-strong)">
                {getBracketRoundLabel(round, rounds)}
              </h3>
              <div className="flex flex-1 flex-col justify-around gap-4">
                {bracket.slots
                  .filter((slot) => slot.round === round)
                  .sort((a, b) => a.position - b.position)
                  .map((slot) => (
                    <TournamentBracketSlotCard
                      key={slot.id}
                      slot={slot}
                      slots={bracket.slots}
                      onSelectRound={setSelectedRound}
                      fixture={fixtures.find((fixture) => fixture.id === slot.fixtureId)}
                      schedulingOpen={bracket.schedulingOpen === true}
                      actions={{
                        status,
                        canManage,
                        busy,
                        confirmedMatches,
                        onSchedule,
                        onReady,
                        participant: Boolean(
                          viewerId &&
                          (viewerId === slot.player1Id || viewerId === slot.player2Id),
                        ),
                      }}
                    />
                  ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </>
  );
}

export function TournamentBracketView(props: Props) {
  const { bracket, standings, status } = props;
  return (
    <section
      id="bracket"
      aria-label="Tournament bracket"
      className="tournament-section min-w-0"
    >
      <h2 className="mb-4 text-xl font-semibold">Tournament bracket</h2>
      {status === "completed" ? (
        <TournamentChampion bracket={bracket} standings={standings} />
      ) : (
        <p className="mb-4 text-sm text-(--app-text-muted)">
          After the deadline, results remain provisional while admitted submissions await
          Judge verdicts, for up to 30 minutes. The server finalizes the bracket.
        </p>
      )}
      {!bracket.slots.length ? (
        <p>
          {status === "completed"
            ? "No bracket was drawn."
            : "The bracket will appear after the scheduled start."}
        </p>
      ) : (
        <BracketRounds {...props} />
      )}
    </section>
  );
}
