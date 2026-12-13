"use client";

import { useEffect, useRef, useState } from "react";
import { openReplaySession } from "@/entities/match/client";
import {
  isManagementAccessError,
  managementRequest,
  ManagementError,
} from "@/shared/api/management";
import { ReplayRecorder } from "./recorder";
import { acquireReplayOwnership } from "./ownership";

type Params = {
  scopePath: string;
  viewerId: string | null;
  enabled: boolean;
  recover?: boolean;
  language: string | null;
  sourceCode: string;
  onRestore: (
    language: string,
    sourceCode: string,
    drafts: Record<string, string>,
  ) => void;
  onAccessError?: (error: unknown) => void;
};

export function useReplayCapture(params: Params) {
  const recorder = useRef<ReplayRecorder | null>(null);
  const ownership = useRef<ReturnType<typeof acquireReplayOwnership> | null>(null);
  const [waitingKey, setWaitingKey] = useState("");
  const latest = useRef(params);
  const [readyKey, setReadyKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    latest.current = params;
  });
  const key = `${params.scopePath}:${params.viewerId}`;

  useEffect(() => {
    const initial = latest.current;
    if ((!initial.enabled && !initial.recover) || !initial.viewerId || !initial.language)
      return;
    const expectedOwnerId = initial.viewerId;
    const ownerQuery = new URLSearchParams({ expectedOwnerId }).toString();
    if (!initial.enabled) {
      try {
        const saved = JSON.parse(
          window.localStorage.getItem(`codefight:replay:${key}`) ?? "null",
        );
        if (!Array.isArray(saved?.pending) || !saved.pending.length) return;
      } catch {
        return;
      }
    }
    function startCapture() {
      setWaitingKey("");
      setError(null);
      setReadyKey("");
      let disposed = false;
      let initializing = false;
      let denied = false;
      const controller = new AbortController();
      let instance: ReplayRecorder | null = null;
      const startupTimer = window.setTimeout(() => {
        if (disposed || instance || denied) return;
        denied = true;
        controller.abort();
        setReadyKey(key);
        setError("Replay is unavailable. You can continue solving this problem.");
      }, 8000);
      async function flush() {
        if (disposed || denied || initializing) return;
        try {
          if (!instance) {
            initializing = true;
            const session = await openReplaySession(
              initial.scopePath,
              expectedOwnerId,
              { language: initial.language!, source_code: initial.sourceCode },
              controller.signal,
            );
            if (disposed || denied) return;
            window.clearTimeout(startupTimer);
            instance = new ReplayRecorder(
              `codefight:replay:${key}`,
              { language: session.language, sourceCode: session.source_code },
              {
                events: (events) =>
                  managementRequest(`${initial.scopePath}/events?${ownerQuery}`, {
                    method: "POST",
                    body: { events },
                    keepalive: true,
                  }),
                snapshot: (snapshot) =>
                  managementRequest(`${initial.scopePath}/snapshots?${ownerQuery}`, {
                    method: "POST",
                    body: snapshot,
                  }),
              },
              {
                getItem: (key) => window.localStorage.getItem(key),
                setItem: (key, value) => window.localStorage.setItem(key, value),
                removeItem: (key) => window.localStorage.removeItem(key),
              },
              () => performance.now(),
              Date.now(),
              session,
            );
            if (initial.enabled) {
              recorder.current = instance;
              initial.onRestore(
                instance.state.language,
                instance.state.sourceCode,
                instance.state.drafts,
              );
              setReadyKey(key);
            }
          }
          await instance.flush();
          if (!disposed) setError(null);
        } catch (error) {
          if (!disposed) {
            window.clearTimeout(startupTimer);
            if (isManagementAccessError(error)) {
              denied = true;
              instance?.revoke();
              try {
                window.localStorage.removeItem(`codefight:replay:${key}`);
              } catch {
                /* Storage may be disabled. */
              }
              initial.onAccessError?.(error);
              setReadyKey("");
              setError("Your session no longer has access to this recording.");
            } else if (!instance) {
              denied = true;
              setReadyKey(key);
              setError("Replay is unavailable. You can continue solving this problem.");
            } else if (error instanceof ManagementError && error.status === 409) {
              denied = true;
              setError(
                "Replay changed in another browser. Buffered changes are kept locally; recording is paused.",
              );
            } else if (
              error instanceof ManagementError &&
              error.status >= 400 &&
              error.status < 500 &&
              error.status !== 429
            ) {
              denied = true;
              setError(
                "Replay delivery was rejected by the server. Reopen this problem to retry.",
              );
            } else
              setError(
                "Replay has unsent changes. Delivery will be retried while this page is open.",
              );
          }
        } finally {
          initializing = false;
        }
      }
      void flush();
      const timer = window.setInterval(() => void flush(), 2000);
      const onFlush = () => {
        void flush();
      };
      window.addEventListener("online", onFlush);
      window.addEventListener("pagehide", onFlush);
      document.addEventListener("visibilitychange", onFlush);
      return () => {
        disposed = true;
        controller.abort();
        window.clearTimeout(startupTimer);
        window.clearInterval(timer);
        window.removeEventListener("online", onFlush);
        window.removeEventListener("pagehide", onFlush);
        document.removeEventListener("visibilitychange", onFlush);
        if (instance) {
          void instance.finish().catch(() => {});
          instance.detach();
          if (recorder.current === instance) recorder.current = null;
        }
      };
    }
    const lease = acquireReplayOwnership(`codefight:replay:${key}`, {
      acquired: startCapture,
      waiting: () => {
        setWaitingKey(key);
        setReadyKey("");
      },
      unavailable: () => {
        setWaitingKey("");
        setReadyKey(key);
        setError("Replay is unavailable. You can continue solving this problem.");
      },
    });
    ownership.current = lease;
    return () => {
      lease.dispose();
      if (ownership.current === lease) ownership.current = null;
    };
  }, [params.enabled, params.recover, key]);

  const waiting = params.enabled && waitingKey === key;
  return {
    recorder,
    error,
    takeOver: waiting ? () => ownership.current?.transfer() : null,
    initializing: params.enabled && (readyKey !== key || waiting),
  };
}
