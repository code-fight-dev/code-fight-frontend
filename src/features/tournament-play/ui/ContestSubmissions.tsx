"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getChallengeByTaskId } from "@/entities/challenge/client";
import type { TaskSubmissionSummary } from "@/entities/challenge";
import type { ContestProblem } from "@/entities/tournament";
import { isManagementAccessError, managementErrorMessage } from "@/shared/api/management";
import { Button } from "@/shared/ui/Button";
import { LocalTimestamp } from "@/shared/ui/LocalTimestamp";
import { ContestSolutionViewer } from "./ContestSolutionViewer";
import { CONTEST_TASK_BATCH_SIZE } from "../model/contestActivity";

type Entry = { problem: ContestProblem; submission: TaskSubmissionSummary };
const SUBMISSIONS_DISPLAY_STEP = 20;

export function ContestSubmissions({
  tournamentId,
  problems,
}: {
  tournamentId: string;
  problems: ContestProblem[];
}) {
  const [items, setItems] = useState<Entry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);
  const [visibleCount, setVisibleCount] = useState(SUBMISSIONS_DISPLAY_STEP);
  const accessDenied = useRef(false);
  const mounted = useRef(true);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current?.abort();
    };
  }, []);
  function rejectAccess(error: unknown) {
    if (!isManagementAccessError(error)) return;
    accessDenied.current = true;
    request.current?.abort();
    request.current = null;
    setItems(null);
    setLoading(false);
    setDenied(true);
    setError(
      "Your session no longer has access to these submissions. Sign in again to continue.",
    );
  }
  async function load() {
    if (request.current || accessDenied.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    try {
      const entries: Entry[] = [];
      for (let offset = 0; offset < problems.length; offset += CONTEST_TASK_BATCH_SIZE) {
        controller.signal.throwIfAborted();
        const batch = await Promise.all(
          problems
            .slice(offset, offset + CONTEST_TASK_BATCH_SIZE)
            .map(async (problem) => {
              try {
                const challenge = await getChallengeByTaskId(
                  problem.taskId,
                  controller.signal,
                  tournamentId,
                );
                return (challenge?.submissionHistory ?? [])
                  .filter((item) => item.tournamentId === tournamentId && !item.matchId)
                  .map((submission) => ({ problem, submission }));
              } catch (error) {
                if (mounted.current) rejectAccess(error);
                throw error;
              }
            }),
        );
        entries.push(...batch.flat());
      }
      if (!controller.signal.aborted && !accessDenied.current) {
        setItems(
          entries.sort(
            (a, b) =>
              Date.parse(b.submission.createdAt) - Date.parse(a.submission.createdAt),
          ),
        );
        setVisibleCount(SUBMISSIONS_DISPLAY_STEP);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        controller.abort();
        setError(managementErrorMessage(error));
        rejectAccess(error);
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
      }
    }
  }
  return (
    <section
      id="submissions"
      aria-label="Your contest submissions"
      className="tournament-section min-w-0"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Your submissions</h2>
        {!denied && (
          <Button variant="secondary" disabled={loading} onClick={() => void load()}>
            {loading
              ? "Loading submissions…"
              : items === null
                ? "Load my submissions"
                : "Refresh submissions"}
          </Button>
        )}
      </div>
      <p className="mb-4 text-sm leading-6 text-(--app-text-muted)">
        Only your solutions from this contest. Up to 100 recent submissions per problem in
        this contest are loaded. Older submissions from this contest may be absent.
      </p>
      {error && (
        <div role="alert" className="tournament-notice mb-4 rounded-xl p-4">
          <p>{error}</p>
          {denied ? (
            <Link className="mt-2 inline-block underline" href="/signin">
              Sign in
            </Link>
          ) : (
            <Button
              variant="secondary"
              className="mt-3"
              disabled={loading}
              onClick={() => void load()}
            >
              Retry submissions
            </Button>
          )}
        </div>
      )}
      {loading && <p role="status">Loading your contest submissions…</p>}
      {items?.length === 0 && (
        <p>No contest submissions are available in your recent history.</p>
      )}
      {!!items?.length && (
        <p role="status" className="mb-3 text-xs text-(--app-text-muted)">
          Showing {Math.min(visibleCount, items.length)} of {items.length} loaded
          submissions.
        </p>
      )}
      <ul className="grid min-w-0 gap-3">
        {items?.slice(0, visibleCount).map(({ problem, submission }) => (
          <li key={submission.id} className="tournament-card min-w-0 rounded-xl p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <Link
                className="tournament-focus min-w-0 text-sm font-semibold wrap-anywhere hover:underline"
                href={`/tournaments/${encodeURIComponent(tournamentId)}/problems/${encodeURIComponent(problem.taskId)}`}
              >
                {problem.position}. {problem.title}
              </Link>
              <span className="tournament-badge">
                {submission.verdict?.replaceAll("_", " ") ??
                  submission.status.replaceAll("_", " ")}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-(--app-text-muted)">
              <span>{submission.language}</span>
              <span>
                {submission.passedTests}/{submission.totalTests} tests
              </span>
              <span>
                {submission.runTimeMs == null
                  ? "Runtime unavailable"
                  : `${submission.runTimeMs} ms`}
              </span>
              <LocalTimestamp value={submission.createdAt} />
            </div>
            <ContestSolutionViewer
              tournamentId={tournamentId}
              taskId={problem.taskId}
              submissionId={submission.id}
              onAccessError={rejectAccess}
            />
          </li>
        ))}
      </ul>
      {items && visibleCount < items.length && (
        <Button
          variant="secondary"
          className="mt-4"
          disabled={loading}
          onClick={() => setVisibleCount((count) => count + SUBMISSIONS_DISPLAY_STEP)}
        >
          Show more loaded submissions
        </Button>
      )}
    </section>
  );
}
