import Link from "next/link";
import type { PracticeSubmission } from "@/entities/viewer";
import { cn } from "@/shared/lib/cn";
import { RecentMatchTimestamp } from "../recent-matches/RecentMatchTimestamp";

export function PracticeSubmissionHistory({ items }: { items: PracticeSubmission[] }) {
  return items.length === 0 ? (
    <p className="text-sm text-(--app-text-muted)">No practice submissions yet.</p>
  ) : (
    <ol className="divide-y divide-(--app-control-secondary-border) text-sm">
      {items.map((item) => (
        <li
          key={item.submissionId}
          className="py-2.5 sm:flex sm:items-center sm:justify-between sm:gap-4"
        >
          <div className="min-w-0">
            <Link
              href={`/challenges/${encodeURIComponent(item.taskSlug)}`}
              className="font-semibold wrap-anywhere text-(--app-text-strong) underline-offset-4 hover:text-(--app-accent-text) hover:underline"
            >
              {item.taskTitle}
            </Link>
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs wrap-anywhere text-(--app-text-muted)">
              <span className="capitalize">{item.difficulty}</span>
              <span>
                {item.language} {item.languageVersion}
              </span>
            </p>
          </div>
          <div className="mt-1 flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 sm:mt-0 sm:shrink-0 sm:flex-col sm:items-end">
            <span
              className={cn(
                "text-sm font-medium wrap-break-word capitalize",
                item.verdict === "accepted"
                  ? "text-emerald-500"
                  : "text-(--app-text-soft)",
              )}
            >
              {(item.verdict ?? item.status).replaceAll("_", " ")}
            </span>
            <time dateTime={item.submittedAt} className="text-xs text-(--app-text-faint)">
              <RecentMatchTimestamp value={item.submittedAt} />
            </time>
          </div>
        </li>
      ))}
    </ol>
  );
}
