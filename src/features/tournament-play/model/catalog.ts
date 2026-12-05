import type { PublishedTournament } from "@/entities/tournament";

export type TournamentCategory = "upcoming" | "live" | "completed" | "mine";

export function getTournamentFormatLabel(format?: string) {
  switch (format) {
    case "shared_problem_set":
      return "Problem-set contest";
    case "single_elimination":
      return "Single elimination";
    case undefined:
    case "round_robin":
      return "Round robin";
    default:
      return "Other format";
  }
}

export function filterTournamentCatalog<
  T extends Pick<PublishedTournament, "title" | "status" | "format">,
>(items: T[], category: TournamentCategory, query: string, format: string) {
  const search = query.trim().toLocaleLowerCase();
  const status = {
    upcoming: "published",
    live: "running",
    completed: "completed",
    mine: null,
  }[category];
  return items.filter(
    (item) =>
      (!status || item.status === status) &&
      (!format || (item.format ?? "round_robin") === format) &&
      (!search || item.title.toLocaleLowerCase().includes(search)),
  );
}

export function getFeaturedTournament(items: PublishedTournament[]) {
  const live = items.filter((item) => item.status === "running");
  const candidates = live.length
    ? live
    : items.filter((item) => item.status === "published");
  const timestamp = (item: PublishedTournament) =>
    Date.parse((live.length ? item.endsAt : item.startsAt) ?? "") || Infinity;
  return [...candidates].sort((a, b) => timestamp(a) - timestamp(b))[0];
}
