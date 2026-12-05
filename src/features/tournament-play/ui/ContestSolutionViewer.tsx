"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Code2, ChevronDown } from "lucide-react";
import type { TaskSubmission } from "@/entities/challenge";
import { getOwnContestSolution } from "@/entities/challenge/client";
import { useViewerSession } from "@/entities/viewer";
import { isManagementAccessError, managementErrorMessage } from "@/shared/api/management";
import { LocalTimestamp } from "@/shared/ui/LocalTimestamp";
import { Button } from "@/shared/ui/Button";

type Props = {
  tournamentId: string;
  taskId: string;
  submissionId: string;
  onAccessError?: (error: unknown) => void;
};

function OwnedSolution({
  ownerId,
  tournamentId,
  taskId,
  submissionId,
  onAccessError,
}: Props & { ownerId: string }) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [solution, setSolution] = useState<TaskSubmission | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function load() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    try {
      const next = await getOwnContestSolution(
        tournamentId,
        taskId,
        submissionId,
        ownerId,
        controller.signal,
      );
      if (!controller.signal.aborted) setSolution(next);
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(managementErrorMessage(error));
        if (isManagementAccessError(error)) {
          setSolution(null);
          onAccessError?.(error);
        }
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
      if (request.current === controller) request.current = null;
    }
  }
  return (
    <div className="mt-3 min-w-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen(!open);
          if (!open && !solution) void load();
        }}
        className="tournament-focus inline-flex items-center gap-2 rounded-md py-1.5 text-sm font-semibold text-(--app-accent-text)"
      >
        <Code2 aria-hidden="true" className="h-4 w-4" />
        View solution
        <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
      </button>
      {open && (
        <section
          id={panelId}
          aria-label="Your solution"
          aria-busy={loading}
          className="tournament-solution mt-3 min-w-0 rounded-xl p-4"
        >
          {loading && <p role="status">Loading your solution…</p>}
          {error && (
            <div role="alert">
              <p>{error}</p>
              <Button
                variant="secondary"
                disabled={loading}
                className="mt-3"
                onClick={() => void load()}
              >
                Retry solution
              </Button>
            </div>
          )}
          {solution && (
            <>
              <div className="mb-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-(--app-text-muted)">
                <span>
                  {solution.language} {solution.languageVersion}
                </span>
                <span>{solution.verdict?.replaceAll("_", " ") ?? solution.status}</span>
                <span>
                  Runtime:{" "}
                  {solution.runTimeMs == null
                    ? "Not available"
                    : `${solution.runTimeMs} ms`}
                </span>
                <span>
                  Memory:{" "}
                  {solution.peakMemoryKb == null
                    ? "Not available"
                    : `${solution.peakMemoryKb.toLocaleString()} KB`}
                </span>
                <LocalTimestamp value={solution.createdAt} />
              </div>
              <pre
                role="region"
                tabIndex={0}
                aria-label="Read-only solution source"
                className="tournament-focus max-h-96 overflow-auto rounded-lg p-3 font-mono text-sm leading-6"
              >
                <code>{solution.sourceCode}</code>
              </pre>
              <p className="mt-3 text-xs text-(--app-text-muted)">
                Read-only · Your submitted source
              </p>
              <Button
                variant="secondary"
                className="mt-3"
                disabled={loading}
                onClick={() => void load()}
              >
                Refresh solution
              </Button>
            </>
          )}
        </section>
      )}
    </div>
  );
}

export function ContestSolutionViewer(props: Props) {
  const { viewer, isSigningOut } = useViewerSession();
  return viewer && !isSigningOut ? (
    <OwnedSolution
      key={`${viewer.id}:${props.tournamentId}:${props.taskId}:${props.submissionId}`}
      {...props}
      ownerId={viewer.id}
    />
  ) : null;
}
