import { getDifficultyClassName, parseChallengeDifficulty } from "@/entities/challenge";
import type { PracticeSummary, PracticeTaskCounts } from "@/entities/viewer";
import { formatInteger } from "../../model/format";

const levels = ["easy", "medium", "hard"];
function difficultyOrder(key: string) {
  const index = levels.indexOf(key.toLowerCase());
  return index < 0 ? levels.length : index;
}

function color(key: string) {
  const difficulty = parseChallengeDifficulty(key);
  return difficulty ? getDifficultyClassName(difficulty) : "text-(--app-accent-text)";
}

export function TaskRatio({ item }: { item: PracticeTaskCounts }) {
  return (
    <span className="shrink-0 text-[13px]">
      <span className="sr-only">
        {formatInteger(item.solvedTasks)} solved · {formatInteger(item.attemptedTasks)}{" "}
        attempted
      </span>
      <span aria-hidden className="font-semibold">
        {formatInteger(item.solvedTasks)}
        <span className="font-normal text-(--app-text-muted)">
          {" "}
          / {formatInteger(item.attemptedTasks)}
        </span>
      </span>
    </span>
  );
}

export function DifficultyProgress({ summary }: { summary: PracticeSummary }) {
  const { solvedTasks, attemptedTasks } = summary.totals;
  const items = [...summary.byDifficulty].sort(
    (a, b) => difficultyOrder(a.key) - difficultyOrder(b.key),
  );
  if (!items.length) return <p className="text-(--app-text-muted)">No data available.</p>;

  // The open arc reserves space for the pending count. Each level fills its own segment.
  const span = 270 / items.length;
  const gap = Math.min(10, span / 4);
  const length = ((span - gap) / 360) * 100;
  return (
    <div className="flex items-center justify-between gap-3 sm:gap-5">
      <div className="relative w-[45%] max-w-44 shrink-0">
        <svg
          aria-hidden
          viewBox="0 0 160 148"
          fill="none"
          stroke="currentColor"
          strokeWidth="7"
          strokeLinecap="round"
          className="w-full"
        >
          {items.map((item, index) => {
            const progress = item.attemptedTasks
              ? item.solvedTasks / item.attemptedTasks
              : 0;
            return (
              <g
                key={item.key}
                className={color(item.key)}
                transform={`rotate(${135 + gap / 2 + index * span} 80 80)`}
              >
                <circle
                  cx="80"
                  cy="80"
                  r="72"
                  pathLength="100"
                  strokeDasharray={`${length} 100`}
                  opacity=".2"
                />
                {progress > 0 && (
                  <circle
                    cx="80"
                    cy="80"
                    r="72"
                    pathLength="100"
                    strokeDasharray={`${length * Math.min(1, progress)} 100`}
                  />
                )}
              </g>
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <strong className="text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">
            {formatInteger(solvedTasks)}
          </strong>
          <span className="text-xs text-(--app-text-muted)">Solved</span>
        </div>
        <span className="absolute inset-x-0 -bottom-1 text-center text-xs text-(--app-text-muted)">
          {formatInteger(Math.max(0, attemptedTasks - solvedTasks))} in progress
        </span>
      </div>
      <ul className="min-w-0 flex-1 divide-y divide-(--app-control-secondary-border)">
        {items.map((item) => (
          <li key={item.key} className="py-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-1">
              <span className={`text-[13px] font-semibold capitalize ${color(item.key)}`}>
                {item.key}
              </span>
              <TaskRatio item={item} />
            </div>
            <div className="text-xs text-(--app-text-muted)">
              {formatInteger(item.availableTasks)} available
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
