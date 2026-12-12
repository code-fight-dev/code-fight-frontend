"use client";

import { Button } from "@/shared/ui/Button";

export function ReplayCaptureNotice({
  error,
  initializing,
  onTakeOver,
}: {
  error?: string | null;
  initializing?: boolean;
  onTakeOver?: (() => void) | null;
}) {
  const message = onTakeOver
    ? "This problem is being edited in another tab."
    : error || (initializing ? "Preparing your workspace…" : null);
  if (!message) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-3">
      <p role="status" className="text-sm text-(--app-text-muted)">
        {message}
      </p>
      {onTakeOver && (
        <Button variant="secondary" onClick={onTakeOver}>
          Continue in this tab
        </Button>
      )}
    </div>
  );
}
