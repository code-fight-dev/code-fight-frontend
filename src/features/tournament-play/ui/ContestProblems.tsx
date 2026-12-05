import Link from "next/link";
import type { ContestProblem } from "@/entities/tournament";
import { CircleCheck, Clock3, PencilLine } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import type { ContestProblemActivity } from "../model/contestActivity";

export function ContestProblems({
  id,
  problems,
  selectedTaskId,
  compact = false,
  progress,
}: {
  id: string;
  problems: ContestProblem[];
  selectedTaskId?: string;
  compact?: boolean;
  progress?: Record<string, ContestProblemActivity>;
}) {
  return (
    <section
      id="problems"
      className={cn(
        "tournament-section min-w-0",
        !compact && "tournament-card rounded-2xl p-5",
      )}
      aria-label="Contest problems"
    >
      <h2 className={compact ? "sr-only" : "mb-4 text-xl font-semibold"}>Problems</h2>
      {problems.length === 0 ? (
        <p>Problems will appear after the scheduled start.</p>
      ) : (
        <ol className={cn("flex gap-3", compact ? "overflow-x-auto pb-2" : "flex-wrap")}>
          {problems.map((problem) => (
            <li
              key={problem.taskId}
              className={cn("max-w-full min-w-0", compact && "w-60 shrink-0")}
            >
              <Link
                href={`/tournaments/${encodeURIComponent(id)}/problems/${encodeURIComponent(problem.taskId)}`}
                aria-current={problem.taskId === selectedTaskId ? "page" : undefined}
                className="tournament-focus block rounded-xl border border-(--app-control-secondary-border) px-4 py-3 text-sm wrap-anywhere aria-[current=page]:border-(--app-accent-text)"
              >
                {problem.position}. {problem.title}{" "}
                <span className="text-xs text-(--app-text-muted) capitalize">
                  ({problem.difficulty})
                </span>
                {progress?.[problem.taskId]?.solved && (
                  <span className="mt-2 flex items-center gap-1.5 text-xs text-(--app-accent-text)">
                    <CircleCheck aria-hidden="true" className="h-3.5 w-3.5" />
                    Solved
                  </span>
                )}
                {progress?.[problem.taskId]?.pending && (
                  <span className="mt-2 flex items-center gap-1.5 text-xs text-(--app-text-muted)">
                    <Clock3 aria-hidden="true" className="h-3.5 w-3.5" />
                    Pending verdict
                  </span>
                )}
                {progress?.[problem.taskId]?.attempted &&
                  !progress[problem.taskId].solved &&
                  !progress[problem.taskId].pending && (
                    <span className="mt-2 flex items-center gap-1.5 text-xs text-(--app-text-muted)">
                      <PencilLine aria-hidden="true" className="h-3.5 w-3.5" />
                      Attempted
                    </span>
                  )}
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
