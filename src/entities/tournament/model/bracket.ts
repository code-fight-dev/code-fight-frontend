import { isRecord } from "@/shared/api/management";

export type TournamentBracketSlot = {
  id: string;
  round: number;
  position: number;
  player1Id: string | null;
  player1: string | null;
  player2Id: string | null;
  player2: string | null;
  winnerId: string | null;
  fixtureId: string | null;
  matchId: string | null;
  nextSlotId: string | null;
  nextSlotSide: 1 | 2 | null;
  status: string;
};

export type TournamentBracket = {
  championId: string | null;
  schedulingOpen?: boolean;
  slots: TournamentBracketSlot[];
};

function isNullableString(value: unknown): value is string | null {
  return value === null || (typeof value === "string" && value.length > 0);
}

function isSlot(value: unknown): value is TournamentBracketSlot {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.round === "number" &&
    Number.isSafeInteger(value.round) &&
    value.round >= 1 &&
    value.round <= 4 &&
    typeof value.position === "number" &&
    Number.isSafeInteger(value.position) &&
    value.position >= 1 &&
    value.position <= 8 &&
    [
      value.player1Id,
      value.player1,
      value.player2Id,
      value.player2,
      value.winnerId,
      value.fixtureId,
      value.matchId,
      value.nextSlotId,
    ].every(isNullableString) &&
    (value.player1Id === null) === (value.player1 === null) &&
    (value.player2Id === null) === (value.player2 === null) &&
    (value.winnerId === null ||
      value.winnerId === value.player1Id ||
      value.winnerId === value.player2Id) &&
    (value.nextSlotId === null
      ? value.nextSlotSide === null
      : value.nextSlotSide === 1 || value.nextSlotSide === 2) &&
    typeof value.status === "string"
  );
}

export function isTournamentBracket(value: unknown): value is TournamentBracket {
  if (
    !isRecord(value) ||
    !isNullableString(value.championId) ||
    (value.schedulingOpen !== undefined && typeof value.schedulingOpen !== "boolean") ||
    !Array.isArray(value.slots) ||
    value.slots.length > 15 ||
    !value.slots.every(isSlot)
  )
    return false;
  const slots = new Map(value.slots.map((slot) => [slot.id, slot]));
  const positions = new Set(value.slots.map((slot) => `${slot.round}:${slot.position}`));
  const destinations = value.slots.filter((slot) => slot.nextSlotId !== null);
  return (
    slots.size === value.slots.length &&
    positions.size === value.slots.length &&
    new Set(destinations.map((slot) => `${slot.nextSlotId}:${slot.nextSlotSide}`))
      .size === destinations.length &&
    destinations.every((slot) => slots.get(slot.nextSlotId!)?.round === slot.round + 1)
  );
}

export function getBracketSlotStatusLabel(status: string) {
  switch (status) {
    case "waiting":
      return "Waiting for earlier rounds";
    case "bye":
      return "BYE · Automatic advance";
    case "ready":
      return "Ready to activate";
    case "replay_required":
      return "Replay required";
    case "pending":
      return "Ready check";
    case "running":
      return "In progress";
    case "finished":
      return "Finished";
    case "closed":
      return "Closed without a winner";
    default:
      return status.replaceAll("_", " ");
  }
}
