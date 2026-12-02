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
  return seconds == null ? "—" : `${new Intl.NumberFormat("en-US").format(seconds)} s`;
}
