import type { ContestRatingResult } from "../api/play";
import { cn } from "@/shared/lib/cn";

const ratingFormatter = new Intl.NumberFormat("en-US");
const changeFormatter = new Intl.NumberFormat("en-US", { signDisplay: "always" });

export function ContestRatingChange({
  contestRatingBefore: before,
  contestRatingAfter: after,
}: ContestRatingResult) {
  if (before == null && after == null) {
    return <span className="text-(--app-text-muted)">No rating change available</span>;
  }
  const delta = before != null && after != null ? after - before : null;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2 tabular-nums">
      <span title="Contest rating before and after this tournament">
        {before == null ? "—" : ratingFormatter.format(before)} →{" "}
        {after == null ? "—" : ratingFormatter.format(after)}
      </span>
      {delta !== null && (
        <span
          className={cn(
            "font-semibold",
            delta > 0
              ? "text-(--app-result-positive)"
              : delta < 0
                ? "text-(--app-result-negative)"
                : "text-(--app-text-muted)",
          )}
        >
          ({changeFormatter.format(delta)})
        </span>
      )}
    </span>
  );
}
