"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getTournamentBoard, type TournamentBoard } from "@/entities/tournament";
import { managementErrorMessage } from "@/shared/api/management";

export const TOURNAMENT_POLL_INTERVAL_MS = 5_000;

export function useTournamentBoard(id: string) {
  const [board, setBoard] = useState<TournamentBoard | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const mutating = useRef(false);
  const currentBoard = useRef<TournamentBoard | null>(null);

  const readBoard = useCallback(
    async (signal: AbortSignal) => {
      const next = await getTournamentBoard(id, signal);
      if (!signal.aborted) {
        currentBoard.current = next;
        setBoard(next);
      }
    },
    [id],
  );

  const refresh = useCallback(
    async (clearError = true) => {
      if (mutating.current) return;
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      if (clearError) setError("");
      try {
        await readBoard(controller.signal);
      } catch (error) {
        if (!controller.signal.aborted) setError(managementErrorMessage(error));
      } finally {
        if (request.current === controller) request.current = null;
      }
    },
    [readBoard],
  );

  useEffect(() => {
    setBoard(null);
    currentBoard.current = null;
    mutating.current = false;
    setBusy(false);
    void refresh();
    const update = () => {
      if (
        document.visibilityState === "visible" &&
        currentBoard.current?.tournament.status !== "completed" &&
        !request.current
      ) {
        void refresh(false);
      }
    };
    const timer = window.setInterval(update, TOURNAMENT_POLL_INTERVAL_MS);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
      request.current?.abort();
    };
  }, [refresh]);

  async function act(action: (signal: AbortSignal) => Promise<unknown>) {
    if (mutating.current) return;
    mutating.current = true;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    try {
      await action(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) setError(managementErrorMessage(error));
    }
    try {
      if (!controller.signal.aborted) await readBoard(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) setError(managementErrorMessage(error));
    } finally {
      if (request.current === controller) {
        request.current = null;
        mutating.current = false;
        setBusy(false);
      }
    }
  }

  return { board, error, busy, refresh, act };
}
