"use client";

import { useSyncExternalStore } from "react";
import type { ScheduleFields } from "../model/schedule";

const subscribe = () => () => {};
const getZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const getServerZone = () => "";

export function TournamentScheduleFields({
  values,
  disabled,
  onChange,
}: {
  values: ScheduleFields;
  disabled: boolean;
  onChange: (values: ScheduleFields) => void;
}) {
  const zone = useSyncExternalStore(subscribe, getZone, getServerZone);
  return (
    <fieldset disabled={disabled} className="grid gap-3">
      <legend className="mb-3 text-sm">Schedule{zone ? ` (${zone})` : ""}</legend>
      {(
        [
          ["registrationClosesAt", "Registration closes"],
          ["startsAt", "Scheduled start"],
          ["endsAt", "Scheduled end"],
        ] as const
      ).map(([field, label]) => (
        <label key={field} className="grid gap-2 text-sm">
          {label}
          <input
            type="datetime-local"
            step="1"
            aria-required="true"
            value={values[field]}
            onChange={(event) => onChange({ ...values, [field]: event.target.value })}
            className="rounded-xl border border-(--app-control-secondary-border) bg-(--app-control-secondary-bg) px-3 py-2"
          />
        </label>
      ))}
    </fieldset>
  );
}
