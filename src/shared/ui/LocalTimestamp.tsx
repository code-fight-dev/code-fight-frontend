"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const getSnapshot = () => true;
const getServerSnapshot = () => false;

export function LocalTimestamp({ value }: { value?: string | null }) {
  const hydrated = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  if (!value || !Number.isFinite(Date.parse(value))) return <span>Not recorded</span>;

  const formatted = new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "longOffset",
    ...(hydrated ? {} : { timeZone: "UTC" }),
  }).format(new Date(value));

  return <time dateTime={value}>{formatted}</time>;
}
