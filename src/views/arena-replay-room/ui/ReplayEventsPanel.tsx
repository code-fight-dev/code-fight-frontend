"use client";

import { useId, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { ReplayActivity } from "@/features/match-replay/model/activity";

function formatTime(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export function ReplayEventsPanel({
  events,
  onSeek,
}: {
  events: ReplayActivity[];
  onSeek: (timeMs: number, seq?: number) => void;
}) {
  const [open, setOpen] = useState(true);
  const id = useId();
  return (
    <aside className="challenge-panel min-w-0 self-start rounded-xl p-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="challenge-focus-ring flex w-full items-center justify-between gap-3 rounded-lg px-1 py-2 text-sm font-semibold"
      >
        Events
        {open ? (
          <ChevronUp aria-hidden className="size-4" />
        ) : (
          <ChevronDown aria-hidden className="size-4" />
        )}
      </button>
      <div id={id} hidden={!open}>
        {events.length ? (
          <ol className="mt-2 max-h-128 space-y-1 overflow-y-auto">
            {events.map((event) => (
              <li key={event.id}>
                <button
                  type="button"
                  onClick={() =>
                    event.seq === undefined
                      ? onSeek(event.tMs)
                      : onSeek(event.tMs, event.seq)
                  }
                  className="challenge-focus-ring flex w-full items-start justify-between gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-(--app-option-active-bg)"
                >
                  <span className="min-w-0 wrap-anywhere">
                    {event.label}
                    {event.executionId && (
                      <span className="mt-0.5 block text-xs text-(--app-text-muted)">
                        #{event.executionId.slice(0, 8)}
                      </span>
                    )}
                  </span>
                  <time className="shrink-0 text-xs text-(--app-text-muted) tabular-nums">
                    {formatTime(event.tMs)}
                  </time>
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="px-1 py-3 text-sm text-(--app-text-muted)">
            No recorded runs or submissions.
          </p>
        )}
      </div>
    </aside>
  );
}
