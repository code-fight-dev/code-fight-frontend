type Handlers = {
  acquired: () => () => void;
  waiting: () => void;
  unavailable: () => void;
};

export function acquireReplayOwnership(name: string, handlers: Handlers) {
  if (!navigator.locks || typeof BroadcastChannel === "undefined") {
    handlers.unavailable();
    return { transfer() {}, dispose() {} };
  }
  const channel = new BroadcastChannel(name);
  const controller = new AbortController();
  let disposed = false;
  let hidden = false;
  let requesting = false;
  let transferRequested = false;
  let retryRequested = false;
  let release: (() => void) | null = null;
  let stop: (() => void) | null = null;
  let pending: Promise<unknown> | null = null;

  function yieldOwnership() {
    if (!release) return;
    // Persist and detach before granting another tab access to the shared outbox.
    stop?.();
    stop = null;
    const resolve = release;
    release = null;
    resolve();
    if (!disposed) handlers.waiting();
  }

  function acquire(transfer = false) {
    if (disposed || hidden || release) return;
    if (requesting) {
      transferRequested ||= transfer;
      retryRequested ||= !transfer;
      return;
    }
    requesting = true;
    let owned = false;
    pending = navigator.locks
      .request(
        name,
        transfer ? { signal: controller.signal } : { ifAvailable: true },
        async (lock) => {
          requesting = false;
          if (lock) owned = true;
          if (disposed || hidden) return;
          if (!lock) {
            handlers.waiting();
            if (transferRequested) {
              transferRequested = false;
              retryRequested = false;
              acquire(true);
            } else if (retryRequested) {
              retryRequested = false;
              acquire();
            }
            return;
          }
          transferRequested = false;
          retryRequested = false;
          const held = new Promise<void>((resolve) => {
            release = resolve;
          });
          stop = handlers.acquired();
          await held;
        },
      )
      .then(() => {
        // Notify waiters only after the browser has actually released the lock.
        if (owned) {
          channel.postMessage("released");
          if (!disposed && !hidden) acquire();
        }
      })
      .catch(() => {
        requesting = false;
        if (!disposed) handlers.unavailable();
      });
    if (transfer) channel.postMessage("transfer");
  }

  channel.onmessage = ({ data }) => {
    if (disposed) return;
    if (data === "transfer") yieldOwnership();
    else if (data === "released") acquire();
  };
  const onFocus = () => acquire();
  const onHide = () => {
    hidden = true;
    yieldOwnership();
  };
  const onShow = () => {
    hidden = false;
    acquire();
  };
  window.addEventListener("focus", onFocus);
  window.addEventListener("pagehide", onHide);
  window.addEventListener("pageshow", onShow);
  acquire();
  return {
    transfer: () => acquire(true),
    dispose() {
      disposed = true;
      controller.abort();
      yieldOwnership();
      void (pending ?? Promise.resolve()).finally(() => channel.close());
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("pageshow", onShow);
    },
  };
}
