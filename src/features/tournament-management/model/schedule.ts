import type { ScheduledTournamentInput } from "@/entities/tournament";

export type ScheduleFields = ScheduledTournamentInput;

export const EMPTY_SCHEDULE: ScheduleFields = {
  registrationClosesAt: "",
  startsAt: "",
  endsAt: "",
};

function toUtc(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(value)) {
    throw new Error("Enter all three schedule dates in your local time zone.");
  }
  const date = new Date(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  const local = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  if (
    !Number.isFinite(date.getTime()) ||
    local !== (value.length === 16 ? `${value}:00` : value)
  ) {
    throw new Error(
      "Choose a valid local date and time. This time may fall in a daylight-saving gap.",
    );
  }
  return date.toISOString();
}

export function buildTournamentSchedule(
  values: ScheduleFields,
): ScheduledTournamentInput {
  const schedule = {
    registrationClosesAt: toUtc(values.registrationClosesAt),
    startsAt: toUtc(values.startsAt),
    endsAt: toUtc(values.endsAt),
  };
  if (
    schedule.registrationClosesAt > schedule.startsAt ||
    schedule.endsAt <= schedule.startsAt
  ) {
    throw new Error(
      "Registration must close at or before the start. The end must follow the start.",
    );
  }
  return schedule;
}
