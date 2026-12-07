"use client";

import Link from "next/link";
import type { ReplayPlayer } from "@/features/match-replay";
import { cn } from "@/shared/lib/cn";

type Props = {
  matchId: string;
  status: string;
  players: ReplayPlayer[];
  activePlayerId: string | null;
  onSelectPlayer: (playerId: string) => void;
};

function formatStatus(status: string) {
  return status.replaceAll("_", " ");
}

export function ArenaReplayHeaderBar({
  matchId,
  status,
  players,
  activePlayerId,
  onSelectPlayer,
}: Props) {
  return (
    <div className="challenge-panel mb-3 space-y-3 rounded-2xl p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/arena"
          className="challenge-focus-ring inline-flex h-9 items-center gap-2 rounded-lg border border-(--app-option-border) bg-(--app-option-bg) px-3 text-[13px] font-semibold text-(--app-text-muted) transition-colors hover:border-(--app-option-active-border) hover:text-(--app-text-strong)"
        >
          Back to arena
        </Link>

        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <span className="inline-flex items-center rounded-full border border-(--app-option-active-border) bg-(--app-accent-soft-bg) px-3 py-1 text-(--app-accent-text)">
            Replay
          </span>
          <span className="inline-flex items-center rounded-full border border-(--app-option-border) bg-(--app-option-bg) px-3 py-1 text-(--app-text-muted)">
            Match {matchId.slice(0, 8)}
          </span>
          <span className="inline-flex items-center rounded-full border border-(--app-option-border) bg-(--app-option-bg) px-3 py-1 text-(--app-text-muted) capitalize">
            {formatStatus(status)}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {players.map((player) => (
          <button
            key={player.id}
            type="button"
            aria-pressed={activePlayerId === player.id}
            onClick={() => onSelectPlayer(player.id)}
            className={cn(
              "challenge-focus-ring inline-flex min-h-9 max-w-full items-center rounded-full border px-3 py-1.5 text-left text-[12px] font-medium tracking-[-0.02em] wrap-anywhere transition-colors",
              activePlayerId === player.id
                ? "border-(--app-option-active-border) bg-(--app-option-active-bg) text-(--app-text-strong)"
                : "border-(--app-option-border) bg-(--app-option-bg) text-(--app-text-muted) hover:border-(--app-option-active-border) hover:text-(--app-text-strong)",
            )}
          >
            {player.displayName}
          </button>
        ))}
      </div>
    </div>
  );
}
