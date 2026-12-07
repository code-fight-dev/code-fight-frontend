import { vi } from "vitest";

export function installReplayOwnership() {
  const held = new Set<string>();
  const queues = new Map<string, Array<() => void>>();
  const locks = {
    request: vi.fn(
      (name: string, options: LockOptions, callback: LockGrantedCallback<unknown>) =>
        new Promise((resolve, reject) => {
          if (options.ifAvailable && options.signal) {
            reject(
              new DOMException(
                "ifAvailable cannot be combined with signal",
                "NotSupportedError",
              ),
            );
            return;
          }
          let granted = false;
          const run = () => {
            if (options.signal?.aborted) {
              reject(new DOMException("Aborted", "AbortError"));
              return;
            }
            held.add(name);
            granted = true;
            void Promise.resolve()
              .then(() => callback({ name, mode: "exclusive" }))
              .then(
                (value) => {
                  held.delete(name);
                  queues.get(name)?.shift()?.();
                  resolve(value);
                },
                (error) => {
                  held.delete(name);
                  queues.get(name)?.shift()?.();
                  reject(error);
                },
              );
          };
          if (held.has(name) && options.ifAvailable) {
            void Promise.resolve()
              .then(() => callback(null))
              .then(resolve, reject);
          } else if (held.has(name)) {
            const queue = queues.get(name) ?? [];
            queues.set(name, queue);
            queue.push(run);
            options.signal?.addEventListener(
              "abort",
              () => {
                if (granted) return;
                const index = queue.indexOf(run);
                if (index >= 0) queue.splice(index, 1);
                reject(new DOMException("Aborted", "AbortError"));
              },
              { once: true },
            );
          } else run();
        }),
    ),
  };
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
  const channels = new Set<Channel>();
  class Channel {
    onmessage: ((event: MessageEvent) => void) | null = null;
    constructor(readonly name: string) {
      channels.add(this);
    }
    postMessage(data: unknown) {
      for (const target of channels) {
        if (target === this || target.name !== this.name) continue;
        void Promise.resolve().then(() => {
          if (channels.has(target)) target.onmessage?.({ data } as MessageEvent);
        });
      }
    }
    close() {
      channels.delete(this);
    }
  }
  vi.stubGlobal("BroadcastChannel", Channel);
  return () => {
    Reflect.deleteProperty(navigator, "locks");
    vi.unstubAllGlobals();
  };
}
