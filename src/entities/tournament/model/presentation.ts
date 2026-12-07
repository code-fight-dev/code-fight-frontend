import type { TournamentStatus } from "../api/play";

export function getTournamentStatusLabel(status: TournamentStatus, scheduled: boolean) {
  if (status === "published") return scheduled ? "Upcoming" : "Registration";
  return status === "running" ? "In progress" : "Completed";
}

export function getFixtureStatusLabel(status: string) {
  switch (status) {
    case "unscheduled":
      return "Not activated";
    case "pending":
      return "Ready check";
    case "running":
      return "In progress";
    case "finished":
      return "Finished";
    case "cancelled":
      return "Cancelled";
    default:
      return status;
  }
}
export function formatContestPenalty(seconds: number | null | undefined) {
  if (seconds == null) return "—";
  const minutes = new Intl.NumberFormat("en-US").format(Math.floor(seconds / 60));
  return `${minutes}m ${String(seconds % 60).padStart(2, "0")}s`;
}
