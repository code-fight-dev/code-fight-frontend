"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getPracticeSubmissions, getPracticeSummary } from "@/entities/viewer";
import type { PracticeSubmissionPage, PracticeSummary } from "@/entities/viewer";
import { isManagementAccessError, managementErrorMessage } from "@/shared/api/management";

type Resource<T> = { data: T | null; loading: boolean; error: string };

export function usePracticeAnalytics(profileId: string) {
  const [summary, setSummary] = useState<Resource<PracticeSummary>>({
    data: null,
    loading: true,
    error: "",
  });
  const [history, setHistory] = useState<Resource<PracticeSubmissionPage>>({
    data: null,
    loading: true,
    error: "",
  });
  const [accessError, setAccessError] = useState<number | null>(null);
  const denied = useRef(false);
  const summaryRequest = useRef<AbortController | null>(null);
  const historyRequest = useRef<AbortController | null>(null);

  const rejectAccess = useCallback((error: unknown) => {
    if (!isManagementAccessError(error)) return false;
    denied.current = true;
    summaryRequest.current?.abort();
    historyRequest.current?.abort();
    setSummary({ data: null, loading: false, error: "" });
    setHistory({ data: null, loading: false, error: "" });
    setAccessError(error.status);
    return true;
  }, []);

  const loadSummary = useCallback(async () => {
    if (summaryRequest.current || denied.current) return;
    const controller = new AbortController();
    summaryRequest.current = controller;
    setSummary((current) => ({ ...current, loading: true, error: "" }));
    try {
      const data = await getPracticeSummary(profileId, controller.signal);
      if (!controller.signal.aborted) setSummary({ data, loading: false, error: "" });
    } catch (error) {
      if (!controller.signal.aborted && !rejectAccess(error))
        setSummary((current) => ({
          ...current,
          loading: false,
          error: managementErrorMessage(error),
        }));
    } finally {
      if (summaryRequest.current === controller) summaryRequest.current = null;
    }
  }, [profileId, rejectAccess]);

  const loadHistory = useCallback(
    async (cursor?: string) => {
      if (historyRequest.current || denied.current) return;
      const controller = new AbortController();
      historyRequest.current = controller;
      setHistory((current) => ({ ...current, loading: true, error: "" }));
      try {
        const next = await getPracticeSubmissions(profileId, cursor, controller.signal);
        if (controller.signal.aborted) return;
        setHistory((current) => {
          const previous = cursor ? (current.data?.items ?? []) : [];
          const ids = new Set(previous.map((item) => item.submissionId));
          return {
            data: {
              items: [
                ...previous,
                ...next.items.filter((item) => !ids.has(item.submissionId)),
              ],
              nextCursor: next.nextCursor,
            },
            loading: false,
            error: "",
          };
        });
      } catch (error) {
        if (!controller.signal.aborted && !rejectAccess(error))
          setHistory((current) => ({
            ...current,
            loading: false,
            error: managementErrorMessage(error),
          }));
      } finally {
        if (historyRequest.current === controller) historyRequest.current = null;
      }
    },
    [profileId, rejectAccess],
  );

  useEffect(() => {
    void loadSummary();
    void loadHistory();
    return () => {
      summaryRequest.current?.abort();
      historyRequest.current?.abort();
      summaryRequest.current = null;
      historyRequest.current = null;
    };
  }, [loadSummary, loadHistory]);

  return {
    summary,
    history,
    accessError,
    retrySummary: loadSummary,
    loadMore: () => loadHistory(history.data?.nextCursor),
  };
}
