import {
  CalendarDays,
  CircleCheck,
  CircleDot,
  Layers3,
  Network,
  Swords,
} from "lucide-react";
import { getTournamentStatusLabel, type TournamentStatus } from "@/entities/tournament";
import { cn } from "@/shared/lib/cn";
import { getTournamentFormatLabel } from "../model/catalog";

export function TournamentStatusBadge({
  status,
  scheduled,
}: {
  status: TournamentStatus;
  scheduled: boolean;
}) {
  const Icon =
    status === "running"
      ? CircleDot
      : status === "completed"
        ? CircleCheck
        : CalendarDays;
  return (
    <span
      className={cn(
        "tournament-badge",
        status === "running" && "tournament-badge-active",
      )}
    >
      <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      {getTournamentStatusLabel(status, scheduled)}
    </span>
  );
}

export function TournamentFormatLabel({ format }: { format?: string }) {
  const Icon =
    format === "single_elimination"
      ? Network
      : format === "shared_problem_set"
        ? Layers3
        : Swords;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-(--app-text-muted)">
      <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      {getTournamentFormatLabel(format)}
    </span>
  );
}
