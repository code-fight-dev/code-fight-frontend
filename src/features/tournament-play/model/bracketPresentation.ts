import type { TournamentBracketSlot, TournamentStatus } from "@/entities/tournament";

export function getBracketRounds(slots: TournamentBracketSlot[]) {
  return [...new Set(slots.map((slot) => slot.round))].sort((a, b) => a - b);
}

export function getBracketRoundForHash(slots: TournamentBracketSlot[], hash: string) {
  let id: string;
  try {
    id = decodeURIComponent(hash.replace(/^#/, ""));
  } catch {
    return undefined;
  }
  return slots.find((slot) => `bracket-slot-${slot.id}` === id)?.round;
}

export function getBracketRoundLabel(round: number, rounds: number[]) {
  const index = rounds.indexOf(round);
  if (index < 0) return `Round ${round}`;
  return (
    ["Final", "Semifinals", "Quarterfinals", "Round of 16"][rounds.length - index - 1] ??
    `Round ${round}`
  );
}

export function getInitialBracketRound(
  slots: TournamentBracketSlot[],
  status: TournamentStatus,
  viewerId?: string,
) {
  const rounds = getBracketRounds(slots);
  if (status === "completed") return rounds.at(-1) ?? 1;
  const current = viewerId
    ? slots.filter(
        (slot) =>
          (slot.player1Id === viewerId || slot.player2Id === viewerId) &&
          ["ready", "pending", "running", "replay_required"].includes(slot.status),
      )
    : [];
  return current.length === 1 ? current[0].round : (rounds[0] ?? 1);
}
