import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { acquireReplayOwnership } from "@/features/match-replay/model/capture/ownership";
import { installReplayOwnership } from "@/test/helpers/replay-ownership";

let restore: () => void;
const leases: Array<ReturnType<typeof acquireReplayOwnership>> = [];
beforeEach(() => {
  restore = installReplayOwnership();
});
afterEach(() => {
  for (const lease of leases.splice(0)) lease.dispose();
  restore();
});
function lease(key: string) {
  const stopped = vi.fn();
  const handlers = {
    acquired: vi.fn(() => stopped),
    waiting: vi.fn(),
    unavailable: vi.fn(),
  };
  const value = acquireReplayOwnership(key, handlers);
  leases.push(value);
  return { ...value, ...handlers, stopped };
}
describe("replay writer ownership", () => {
  it("keeps a release notification received during an availability check", async () => {
    // Given
    const first = lease("task");
    await vi.waitFor(() => expect(first.acquired).toHaveBeenCalledOnce());
    let finishCheck!: () => Promise<void>;
    vi.mocked(navigator.locks.request).mockImplementationOnce(
      (_name, _options, callback) =>
        new Promise((resolve) => {
          finishCheck = async () => resolve(await callback(null));
        }),
    );
    const messages = vi.spyOn(BroadcastChannel.prototype, "postMessage");
    const second = lease("task");
    // When
    first.dispose();
    await vi.waitFor(() => expect(messages).toHaveBeenCalledWith("released"));
    await finishCheck();
    await vi.waitFor(() => expect(second.acquired).toHaveBeenCalledOnce());
    // Then
    expect(second.unavailable).not.toHaveBeenCalled();
  });
  it("keeps a transfer click received while the initial availability check is pending", async () => {
    // Given
    const first = lease("task");
    const second = lease("task");
    // When
    second.transfer();
    await vi.waitFor(() => expect(second.acquired).toHaveBeenCalledOnce());
    // Then
    expect(first.stopped).toHaveBeenCalledOnce();
  });
  it("grants one writer and detaches it before handing the outbox to another tab", async () => {
    // Given
    const first = lease("same-task");
    const second = lease("same-task");
    await vi.waitFor(() => expect(second.waiting).toHaveBeenCalledOnce());
    expect(first.acquired).toHaveBeenCalledOnce();
    expect(second.acquired).not.toHaveBeenCalled();
    // When
    second.transfer();
    await vi.waitFor(() => expect(second.acquired).toHaveBeenCalledOnce());
    // Then
    expect(first.stopped).toHaveBeenCalledOnce();
    expect(first.stopped.mock.invocationCallOrder[0]).toBeLessThan(
      second.acquired.mock.invocationCallOrder[0],
    );
    // When
    first.transfer();
    await vi.waitFor(() => expect(first.acquired).toHaveBeenCalledTimes(2));
    // Then
    expect(second.stopped).toHaveBeenCalledOnce();
  });

  it("keeps independent players and tasks independent", async () => {
    // Given
    const first = lease("player-a/task-a");
    const second = lease("player-b/task-a");
    const third = lease("player-a/task-b");
    // When
    await vi.waitFor(() => expect(third.acquired).toHaveBeenCalledOnce());
    // Then
    expect(first.acquired).toHaveBeenCalledOnce();
    expect(second.acquired).toHaveBeenCalledOnce();
    expect(second.waiting).not.toHaveBeenCalled();
  });

  it("does not start a disposed tab after its queued transfer request", async () => {
    // Given
    const first = lease("task");
    const second = lease("task");
    await vi.waitFor(() => expect(second.waiting).toHaveBeenCalledOnce());
    // When
    second.transfer();
    second.dispose();
    first.dispose();
    await Promise.resolve();
    // Then
    expect(second.acquired).not.toHaveBeenCalled();
    expect(second.unavailable).not.toHaveBeenCalled();
  });

  it("releases recording on pagehide and reacquires it after a cached page is restored", async () => {
    // Given
    const first = lease("task");
    await vi.waitFor(() => expect(first.acquired).toHaveBeenCalledOnce());
    // When
    window.dispatchEvent(new Event("pagehide"));
    await Promise.resolve();
    window.dispatchEvent(new Event("pageshow"));
    await vi.waitFor(() => expect(first.acquired).toHaveBeenCalledTimes(2));
    // Then
    expect(first.stopped).toHaveBeenCalledOnce();
  });
});
