import type { PracticeSummary as Summary, PracticeTaskCounts } from "@/entities/viewer";
import { formatInteger } from "../../model/format";

function TaskBreakdown({ title, items }: { title: string; items: PracticeTaskCounts[] }) {
  return (
    <div className="min-w-0">
      <h3 className="text-base font-semibold">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-(--app-text-muted)">No data available.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {items.map((item) => (
            <li key={item.key} className="rounded-2xl border border-white/10 p-4">
              <div className="font-medium wrap-break-word capitalize">{item.key}</div>
              <p className="mt-1 text-sm text-(--app-text-muted)">
                {formatInteger(item.solvedTasks)} solved ·{" "}
                {formatInteger(item.attemptedTasks)} attempted
              </p>
              <p className="mt-1 text-xs text-(--app-text-faint)">
                {formatInteger(item.availableTasks)} available{" "}
                {item.availableTasks === 1 ? "task" : "tasks"}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function PracticeSummary({ summary }: { summary: Summary }) {
  return (
    <div>
      <dl className="grid gap-3 sm:grid-cols-3">
        {(
          [
            ["Solved tasks", summary.totals.solvedTasks],
            ["Attempted tasks", summary.totals.attemptedTasks],
            ["Practice submissions", summary.totals.submissions],
          ] as const
        ).map(([label, count]) => (
          <div
            key={label}
            className="app-shell-card-soft profile-card-soft rounded-2xl p-4"
          >
            <dt className="text-sm text-(--app-text-muted)">{label}</dt>
            <dd className="mt-2 text-3xl font-semibold tabular-nums">
              {formatInteger(count)}
            </dd>
          </div>
        ))}
      </dl>
      {summary.totals.submissions === 0 && (
        <p className="mt-4 text-sm text-(--app-text-muted)">
          No practice attempts yet. Your progress will appear after your first submission.
        </p>
      )}
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <TaskBreakdown title="By difficulty" items={summary.byDifficulty} />
        <TaskBreakdown title="By category" items={summary.byCategory} />
        <div className="min-w-0">
          <h3 className="text-base font-semibold">By language</h3>
          {summary.byLanguage.length === 0 ? (
            <p className="mt-3 text-sm text-(--app-text-muted)">No language data yet.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {summary.byLanguage.map((item) => (
                <li
                  key={item.language}
                  className="rounded-2xl border border-white/10 p-4"
                >
                  <div className="font-medium wrap-break-word">{item.language}</div>
                  <p className="mt-1 text-sm text-(--app-text-muted)">
                    {formatInteger(item.solvedTasks)} solved ·{" "}
                    {formatInteger(item.attemptedTasks)} attempted
                  </p>
                  <p className="mt-1 text-xs text-(--app-text-faint)">
                    {formatInteger(item.acceptedSubmissions)} accepted /{" "}
                    {formatInteger(item.submissions)}{" "}
                    {item.submissions === 1 ? "submission" : "submissions"}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-(--app-text-faint)">
            A task can appear in more than one language.
          </p>
        </div>
      </div>
    </div>
  );
}
