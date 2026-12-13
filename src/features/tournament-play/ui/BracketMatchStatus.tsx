import {
  CircleCheck,
  CircleDot,
  CircleSlash,
  Clock3,
  CornerUpRight,
  Play,
  RotateCcw,
  UserCheck,
} from "lucide-react";
import { getBracketSlotStatusLabel } from "@/entities/tournament";
import { cn } from "@/shared/lib/cn";

const icons = {
  waiting: Clock3,
  ready: CircleDot,
  pending: UserCheck,
  running: Play,
  replay_required: RotateCcw,
  bye: CornerUpRight,
  finished: CircleCheck,
  closed: CircleSlash,
};

export function BracketMatchStatus({ status }: { status: string }) {
  const Icon = icons[status as keyof typeof icons] ?? Clock3;
  const active = ["ready", "pending", "running", "replay_required"].includes(status);
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-start gap-1.5 rounded-md border px-2 py-1 text-xs leading-5 text-(--app-text-strong)",
        active
          ? "border-(--app-option-active-border) bg-(--app-accent-soft-bg)"
          : "border-(--app-control-secondary-border) bg-(--app-option-bg)",
        status === "replay_required" && "border-dashed",
        status === "running" && "font-semibold",
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn(
          "mt-0.5 h-4 w-4 shrink-0",
          active || status === "bye" || status === "finished"
            ? "text-(--app-accent-text)"
            : "text-(--app-text-muted)",
        )}
      />
      <span className="min-w-0 wrap-anywhere">{getBracketSlotStatusLabel(status)}</span>
    </span>
  );
}
