import type { TournamentSchedule as Schedule } from "../api/play";
import { LocalTimestamp } from "@/shared/ui/LocalTimestamp";

export function TournamentSchedule({
  schedule,
}: {
  schedule: Schedule & { completedAt?: string | null };
}) {
  const timestamps = [
    ["Registration closes", schedule.registrationClosesAt],
    ["Scheduled start", schedule.startsAt],
    ["Scheduled end", schedule.endsAt],
    ["Completed", schedule.completedAt],
  ].filter(([, value]) => value);

  return (
    <div className="mt-4 text-sm">
      {!schedule.startsAt && <p className="text-(--app-text-soft)">Manual schedule</p>}
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-4">
        {timestamps.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="mb-1 text-xs text-(--app-text-muted)">{label}:</dt>
            <dd className="text-xs leading-5 text-(--app-text-strong)">
              <LocalTimestamp value={value} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
