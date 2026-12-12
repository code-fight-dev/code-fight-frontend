"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getChallengeByTaskId } from "@/entities/challenge/client";
import type { Challenge } from "@/entities/challenge";
import { getCurrentViewer } from "@/entities/viewer";
import {
  ManagementError,
  isManagementAccessError,
  managementErrorMessage,
} from "@/shared/api/management";

const SESSION_CHECK_INTERVAL_MS = 30_000;

export function useContestProblem(
  taskId: string,
  tournamentId: string,
  completed: boolean,
  viewerId?: string,
) {
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState<number | null>(null);
  const request = useRef<AbortController | null>(null);
  const pending = useRef(true);
  const denied = useRef(false);
  const sessionCheckedAt = useRef<number | null>(null);
  const hadHistory = useRef(false);
  const rejectAccess = useCallback((error: unknown) => {
    if (!isManagementAccessError(error)) return false;
    denied.current = true;
    request.current?.abort();
    pending.current = false;
    setChallenge(null);
    setLoading(false);
    setError("");
    setAccessError(error.status);
    return true;
  }, []);
  const refresh = useCallback(async () => {
    if (request.current || denied.current) return;
    const controller = new AbortController();
    request.current = controller;
    try {
      let checkedSession = false;
      const verifySession = async () => {
        const viewer = await getCurrentViewer(controller.signal);
        controller.signal.throwIfAborted();
        if (!viewer) throw new ManagementError("Your session has expired.", 401);
        if (viewer.id !== viewerId)
          throw new ManagementError("The signed-in account has changed.", 403);
        sessionCheckedAt.current = performance.now();
        checkedSession = true;
      };
      // /auth/me is rate limited; its check must not run on every task poll.
      if (
        viewerId &&
        (sessionCheckedAt.current === null ||
          performance.now() - sessionCheckedAt.current >= SESSION_CHECK_INTERVAL_MS)
      ) {
        await verifySession();
      }
      if (controller.signal.aborted) return;
      const next = await getChallengeByTaskId(
        taskId,
        controller.signal,
        viewerId ? tournamentId : undefined,
      );
      if (controller.signal.aborted) return;
      if (!next || next.taskId !== taskId)
        throw new Error("This contest problem is unavailable.");
      // A public task can return 200 without history after logout. Recheck immediately.
      if (
        viewerId &&
        hadHistory.current &&
        next.submissionHistory.length === 0 &&
        !checkedSession
      ) {
        await verifySession();
      }
      if (controller.signal.aborted) return;
      hadHistory.current ||= next.submissionHistory.length > 0;
      const history = next.submissionHistory.filter(
        (item) => item.tournamentId === tournamentId && !item.matchId,
      );
      pending.current = history.some(
        (item) => item.status !== "finished" && item.status !== "failed",
      );
      setChallenge({ ...next, submissionHistory: history });
      setError("");
    } catch (error) {
      if (!controller.signal.aborted && !rejectAccess(error))
        setError(managementErrorMessage(error));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
      if (request.current === controller) request.current = null;
    }
  }, [taskId, tournamentId, viewerId, rejectAccess]);
  useEffect(() => {
    if (accessError) return;
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && (!completed || pending.current))
        void refresh();
    }, 5_000);
    return () => {
      window.clearInterval(timer);
      request.current?.abort();
      request.current = null;
    };
  }, [refresh, completed, accessError]);
  return { challenge, loading, error, refresh, accessError, rejectAccess };
}
