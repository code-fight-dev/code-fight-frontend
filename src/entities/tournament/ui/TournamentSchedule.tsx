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
    <div className="mt-3 text-sm">
      {!schedule.startsAt && <p className="text-(--app-text-soft)">Manual schedule</p>}
      <dl className="grid gap-2">
        {timestamps.map(([label, value]) => (
          <div key={label} className="flex flex-wrap gap-x-2">
            <dt className="text-(--app-text-soft)">{label}:</dt>
            <dd>
              <LocalTimestamp value={value} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
