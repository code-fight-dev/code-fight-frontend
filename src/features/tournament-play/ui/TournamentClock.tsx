"use client";

import { useEffect, useState } from "react";
import { Clock3 } from "lucide-react";
import { LocalTimestamp } from "@/shared/ui/LocalTimestamp";

// Display only: the server remains the authority for submission admission and completion.
export function TournamentClock({ endsAt }: { endsAt: string | null }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = window.setInterval(update, 1_000);
    return () => window.clearInterval(timer);
  }, []);
  if (!endsAt) return null;
  const remaining =
    now === null ? null : Math.max(0, Math.ceil((Date.parse(endsAt) - now) / 1000));
  const label =
    remaining === null
      ? "—"
      : [Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60]
          .map((value) => String(value).padStart(2, "0"))
          .join(":");
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      <span className="inline-flex items-center gap-2">
        <Clock3 aria-hidden="true" className="h-4 w-4 text-(--app-accent-text)" />
        <span
          role="timer"
          aria-label="Estimated time remaining"
          className="font-mono font-semibold tabular-nums"
        >
          {label}
        </span>
        <span className="text-xs text-(--app-text-muted)">Estimated time left</span>
      </span>
      <span className="text-xs text-(--app-text-muted)">
        Ends{" "}
        <span className="whitespace-nowrap">
          <LocalTimestamp value={endsAt} />
        </span>
      </span>
      {remaining === 0 && (
        <p className="w-full text-xs text-(--app-text-muted)">
          Scheduled deadline reached · awaiting server confirmation
        </p>
      )}
    </div>
  );
}
