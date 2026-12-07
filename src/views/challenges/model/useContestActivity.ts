"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getChallengeByTaskId } from "@/entities/challenge/client";
import type { TaskSubmissionSummary } from "@/entities/challenge";
import {
  getContestProblemActivity,
  CONTEST_TASK_BATCH_SIZE,
  type ContestProblemActivity,
} from "@/features/tournament-play/model/contestActivity";
import { isManagementAccessError, managementErrorMessage } from "@/shared/api/management";

type Scope = { tournamentId: string; viewerId?: string };
type ActivityState = {
  scope: Scope;
  progress: Record<string, ContestProblemActivity>;
  error: string;
  loading: boolean;
  accessError?: number;
};

function createAccess(scope: Scope) {
  return {
    scope,
    denied: false,
    revision: 0,
    observations: new Map<
      string,
      { revision: number; activity: ContestProblemActivity }
    >(),
  };
}

export function useContestActivity(
  tournamentId: string,
  taskIds: string[],
  viewerId?: string,
) {
  const signature = JSON.stringify(taskIds);
  const tasks = useMemo<string[]>(() => JSON.parse(signature), [signature]);
  const scope = useMemo(() => ({ tournamentId, viewerId }), [tournamentId, viewerId]);
  const [state, setState] = useState<ActivityState>({
    scope,
    progress: {},
    error: "",
    loading: false,
  });
  const access = useRef(createAccess(scope));
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    const current = createAccess(scope);
    access.current = current;
    return () => {
      current.denied = true;
      request.current?.abort();
      request.current = null;
    };
  }, [scope]);
  const rejectAccess = useCallback(
    (error: unknown) => {
      if (!isManagementAccessError(error) || access.current.scope !== scope) return false;
      if (access.current.denied) return true;
      access.current.denied = true;
      access.current.observations.clear();
      request.current?.abort();
      request.current = null;
      setState({
        scope,
        progress: {},
        error: managementErrorMessage(error),
        loading: false,
        accessError: error.status,
      });
      return true;
    },
    [scope],
  );
  const refresh = useCallback(async () => {
    const current = access.current;
    if (!viewerId || request.current || current.scope !== scope || current.denied) return;
    const controller = new AbortController();
    request.current = controller;
    const revision = current.revision;
    setState((previous) => ({
      scope,
      progress: previous.scope === scope ? previous.progress : {},
      error: "",
      loading: true,
    }));
    try {
      const progress: Record<string, ContestProblemActivity> = {};
      for (let offset = 0; offset < tasks.length; offset += CONTEST_TASK_BATCH_SIZE) {
        controller.signal.throwIfAborted();
        await Promise.all(
          tasks.slice(offset, offset + CONTEST_TASK_BATCH_SIZE).map(async (taskId) => {
            try {
              const task = await getChallengeByTaskId(
                taskId,
                controller.signal,
                tournamentId,
              );
              if (task?.taskId === taskId)
                progress[taskId] = getContestProblemActivity(
                  task.submissionHistory,
                  tournamentId,
                );
            } catch (error) {
              // A permission failure must win even if another request failed first.
              if (access.current === current && !current.denied) rejectAccess(error);
              throw error;
            }
          }),
        );
      }
      if (!controller.signal.aborted && access.current === current && !current.denied) {
        // Editor observations made after this refresh began are newer than its snapshot.
        for (const [taskId, observation] of current.observations)
          if (observation.revision > revision && tasks.includes(taskId))
            progress[taskId] = observation.activity;
        setState({ scope, progress, error: "", loading: false });
      }
    } catch (error) {
      if (!controller.signal.aborted && access.current === current && !current.denied) {
        controller.abort();
        setState((previous) => ({ ...previous, error: managementErrorMessage(error) }));
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        setState((previous) =>
          previous.scope === scope ? { ...previous, loading: false } : previous,
        );
      }
    }
  }, [tasks, tournamentId, viewerId, scope, rejectAccess]);
  useEffect(() => {
    void refresh();
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [refresh]);
  const observe = useCallback(
    (taskId: string, history: TaskSubmissionSummary[]) => {
      const current = access.current;
      if (
        !viewerId ||
        current.scope !== scope ||
        current.denied ||
        !tasks.includes(taskId)
      )
        return;
      const next = getContestProblemActivity(history, tournamentId);
      current.observations.set(taskId, { revision: ++current.revision, activity: next });
      setState((previous) => ({
        ...previous,
        scope,
        progress: {
          ...(previous.scope === scope ? previous.progress : {}),
          [taskId]: next,
        },
      }));
    },
    [viewerId, tournamentId, scope, tasks],
  );
  return {
    progress: state.scope === scope ? state.progress : {},
    loading: state.scope === scope && state.loading,
    error: state.scope === scope ? state.error : "",
    accessError: state.scope === scope ? state.accessError : undefined,
    refresh,
    observe,
    rejectAccess,
  };
}
