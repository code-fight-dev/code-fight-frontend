"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  listPublishedTournaments,
  type PublishedTournament,
} from "@/entities/tournament";
import { managementErrorMessage } from "@/shared/api/management";

export function usePublishedTournaments() {
  const [items, setItems] = useState<PublishedTournament[] | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const request = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    try {
      const next = await listPublishedTournaments(controller.signal);
      if (!controller.signal.aborted) setItems(next);
    } catch (error) {
      if (!controller.signal.aborted) setError(managementErrorMessage(error));
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
  }, []);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 30_000);
    return () => {
      window.clearInterval(timer);
      request.current?.abort();
      request.current = null;
    };
  }, [refresh]);
  return { items, error, loading, refresh };
}
