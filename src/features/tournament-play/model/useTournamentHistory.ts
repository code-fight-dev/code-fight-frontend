"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getTournamentHistory, type TournamentHistoryPage } from "@/entities/tournament";
import { isManagementAccessError, managementErrorMessage } from "@/shared/api/management";

export function useTournamentHistory() {
  const [page, setPage] = useState<TournamentHistoryPage>({ items: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);

  const load = useCallback(async (cursor?: string) => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    try {
      const next = await getTournamentHistory(cursor, controller.signal);
      if (controller.signal.aborted) return;
      setPage((current) => {
        const ids = new Set(current.items.map((item) => item.tournamentId));
        return {
          items: cursor
            ? [
                ...current.items,
                ...next.items.filter((item) => !ids.has(item.tournamentId)),
              ]
            : next.items,
          nextCursor: next.nextCursor,
        };
      });
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(managementErrorMessage(error));
        if (isManagementAccessError(error)) setPage({ items: [] });
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [load]);

  return {
    page,
    loading,
    error,
    retry: () => load(page.nextCursor),
    loadMore: () => (page.nextCursor ? load(page.nextCursor) : Promise.resolve()),
  };
}
