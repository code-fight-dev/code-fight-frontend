import Link from "next/link";
import type { ContestProblem } from "@/entities/tournament";

export function ContestProblems({
  id,
  problems,
  selectedTaskId,
}: {
  id: string;
  problems: ContestProblem[];
  selectedTaskId?: string;
}) {
  return (
    <section
      className="app-surface min-w-0 rounded-2xl p-5"
      aria-label="Contest problems"
    >
      <h2 className="mb-4 text-xl font-semibold">Problems</h2>
      {problems.length === 0 ? (
        <p>Problems will appear after the scheduled start.</p>
      ) : (
        <ol className="flex flex-wrap gap-3">
          {problems.map((problem) => (
            <li key={problem.taskId} className="max-w-full min-w-0">
              <Link
                href={`/tournaments/${encodeURIComponent(id)}/problems/${encodeURIComponent(problem.taskId)}`}
                aria-current={problem.taskId === selectedTaskId ? "page" : undefined}
                className="block rounded-xl border border-(--app-control-secondary-border) px-4 py-3 wrap-break-word underline aria-[current=page]:border-blue-400"
              >
                {problem.position}. {problem.title}{" "}
                <span className="text-sm capitalize">({problem.difficulty})</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
