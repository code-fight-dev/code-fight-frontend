import { ChartNoAxesColumn, Layers, CodeXml } from "lucide-react";
import type { PracticeSummary as Summary } from "@/entities/viewer";
import { formatInteger } from "../../model/format";
import { DifficultyProgress, TaskRatio } from "./DifficultyProgress";
import { PracticeLanguageIcon } from "./PracticeLanguageIcon";

export function PracticeTotals({ totals }: { totals: Summary["totals"] }) {
  return (
    <dl className="@container mx-auto grid max-w-xl grid-cols-[1fr_1.15fr_1.32fr] divide-x divide-(--app-control-secondary-border) sm:grid-cols-3">
      {(
        [
          ["Solved tasks", "Solved", totals.solvedTasks],
          ["Attempted tasks", "Attempted", totals.attemptedTasks],
          ["Practice submissions", "Submissions", totals.submissions],
        ] as const
      ).map(([label, shortLabel, count]) => (
        <div
          key={label}
          className="flex min-w-0 flex-col-reverse justify-end gap-1 px-1 wrap-anywhere"
        >
          <dt className="text-xs leading-4 text-balance text-(--app-text-muted) xl:text-[13px]">
            <span className="sr-only @md:not-sr-only">{label}</span>
            <span aria-hidden className="@md:hidden">
              {shortLabel}
            </span>
          </dt>
          <dd className="text-xl leading-6 font-semibold tracking-tight tabular-nums sm:text-2xl">
            {formatInteger(count)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function BreakdownHeading({
  title,
  icon: Icon,
  showRatio = false,
}: {
  title: string;
  icon: typeof Layers;
  showRatio?: boolean;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
      <h3 className="flex items-center gap-2 font-semibold tracking-tight">
        <Icon aria-hidden size={16} className="text-(--app-accent-text)" />
        {title}
      </h3>
      {showRatio && (
        <span className="text-xs text-(--app-text-muted)">Solved / attempted</span>
      )}
    </div>
  );
}

export function PracticeSummary({ summary }: { summary: Summary }) {
  return (
    <div className="grid gap-5 text-sm wrap-anywhere tabular-nums md:grid-cols-2 lg:grid-cols-[1.15fr_1fr_1fr] lg:gap-0 lg:divide-x lg:divide-(--app-control-secondary-border)">
      <div className="min-w-0 lg:pr-5 xl:pr-8">
        <BreakdownHeading title="By difficulty" icon={ChartNoAxesColumn} showRatio />
        <DifficultyProgress summary={summary} />
      </div>
      <div className="min-w-0 lg:px-5 xl:px-8">
        <BreakdownHeading title="By category" icon={Layers} showRatio />
        {summary.byCategory.length === 0 ? (
          <p className="text-(--app-text-muted)">No data available.</p>
        ) : (
          <ul className="space-y-3">
            {summary.byCategory.map((item) => (
              <li key={item.key}>
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-[13px] font-medium">{item.key}</span>
                    <span className="text-xs text-(--app-text-muted)">
                      {formatInteger(item.availableTasks)} available
                    </span>
                  </div>
                  <TaskRatio item={item} />
                </div>
                <div
                  aria-hidden
                  className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-(--app-control-secondary-border)"
                >
                  <div
                    className="h-full rounded-full bg-linear-to-r from-blue-500 to-cyan-400"
                    style={{
                      width: item.attemptedTasks
                        ? `${Math.min(100, (100 * item.solvedTasks) / item.attemptedTasks)}%`
                        : 0,
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="min-w-0 lg:pl-5 xl:pl-8">
        <BreakdownHeading title="By language" icon={CodeXml} />
        {summary.byLanguage.length === 0 ? (
          <p className="text-(--app-text-muted)">No language data yet.</p>
        ) : (
          <>
            <ul className="space-y-3">
              {summary.byLanguage.map((item) => (
                <li key={item.language} className="flex items-center gap-3">
                  <PracticeLanguageIcon language={item.language} />
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium">
                      {formatInteger(item.solvedTasks)} solved ·{" "}
                      {formatInteger(item.attemptedTasks)} attempted
                    </p>
                    <p className="text-xs text-(--app-text-muted)">
                      {formatInteger(item.acceptedSubmissions)} accepted /{" "}
                      {formatInteger(item.submissions)}{" "}
                      {item.submissions === 1 ? "submission" : "submissions"}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-(--app-text-muted)">
              A task can appear in more than one language.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
