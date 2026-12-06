import { describe, expect, it, vi } from "vitest";
import { ReplayRecorder } from "@/features/match-replay/model/capture/recorder";
import { ManagementError } from "@/shared/api/management";
import type { ReplayCaptureEvent, ReplaySession } from "@/entities/match/client";

function setup(key = "player:task") {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
  const transport = {
    events: vi.fn().mockResolvedValue({}),
    snapshot: vi.fn().mockResolvedValue({}),
  };
  let time = 0;
  const now = () => time;
  const initial = { language: "python", sourceCode: "start" };
  const recorder = new ReplayRecorder(key, initial, transport, storage, now, 100000);
  return {
    recorder,
    transport,
    storage,
    data,
    now,
    initial,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

describe("ReplayRecorder", () => {
  it("retains the original event times and pause when the server rejects a conflicting sequence", async () => {
    // Given
    const { recorder, transport, storage, advance } = setup();
    advance(1000);
    recorder.change("first edit");
    advance(3000);
    recorder.change("second edit");
    transport.events.mockRejectedValue(
      new ManagementError("conflicting replay sequence", 409),
    );
    advance(2000);
    // When
    await expect(recorder.flush()).rejects.toThrow("conflicting replay sequence");
    // Then
    const pending = JSON.parse(storage.getItem("player:task")!).pending;
    const times = pending.flatMap((op: { event?: { t_ms: number } }) =>
      op.event ? [op.event.t_ms] : [],
    );
    expect(times).toEqual([1000, 4000]);
    expect(
      transport.events.mock.calls[0][0].map((event: ReplayCaptureEvent) => event.t_ms),
    ).toEqual([1000, 4000]);
    expect(times[1] - times[0]).toBe(3000);
    expect(recorder.state.sourceCode).toBe("second edit");
  });

  it("restores every language draft after JS to TS and reload", async () => {
    // Given
    const { storage, transport, now } = setup();
    const session: ReplaySession = {
      version: 2,
      started_at: new Date(100000).toISOString(),
      elapsed_ms: 0,
      last_seq: 0,
      last_t_ms: 0,
      language: "javascript",
      source_code: "js starter",
    };
    const recorder = new ReplayRecorder(
      "languages",
      { language: "javascript", sourceCode: "js starter" },
      transport,
      storage,
      now,
      100000,
      session,
    );
    recorder.change("// JS draft");
    recorder.language("typescript", "// TS draft");
    await recorder.flush();
    // When
    const reloaded = new ReplayRecorder(
      "languages",
      { language: "typescript", sourceCode: "ts starter" },
      transport,
      storage,
      now,
      100000,
    );
    reloaded.language("javascript", reloaded.state.drafts.javascript);
    // Then
    expect(reloaded.state.sourceCode).toBe("// JS draft");
    expect(reloaded.state.drafts.typescript).toBe("// TS draft");
    // When
    storage.removeItem("languages");
    const fresh = new ReplayRecorder(
      "languages",
      { language: "typescript", sourceCode: "starter" },
      transport,
      storage,
      now,
      100000,
      {
        ...session,
        last_seq: 3,
        language: "typescript",
        source_code: "// TS draft",
        drafts: { javascript: "// JS draft", typescript: "// TS draft" },
      },
    );
    fresh.language("javascript", fresh.state.drafts.javascript);
    // Then
    expect(fresh.state.sourceCode).toBe("// JS draft");
  });

  it("preserves undo and redo metadata and sends only verdict fields", async () => {
    // Given
    const { recorder, transport } = setup();
    const result = {
      id: "submission",
      verdict: "accepted",
      status: "finished",
      sourceCode: "private source",
      testResults: [],
    };
    // When
    recorder.change("star", [
      { rangeOffset: 4, rangeLength: 1, text: "", operation: "undo" },
    ]);
    recorder.change("start", [
      { rangeOffset: 4, rangeLength: 0, text: "t", operation: "redo" },
    ]);
    recorder.action("submit", "action");
    recorder.verdict("action", result.id, result);
    await recorder.flush();
    // Then
    const events = transport.events.mock.calls.flatMap(([items]) => items);
    expect(events[0].payload.operation).toBe("undo");
    expect(events[1].payload.operation).toBe("redo");
    expect(events.at(-1)!.payload).toEqual({
      action_id: "action",
      execution_id: "submission",
      status: "finished",
      verdict: "accepted",
    });
  });

  it.each([-3600000, 3600000])(
    "uses server elapsed time after reload with browser clock offset %s",
    async (offset) => {
      // Given
      const { storage, transport, now, advance, initial } = setup("unused");
      const session = {
        version: 2,
        started_at: "2026-01-01T10:00:00Z",
        elapsed_ms: 135000,
        last_seq: 10,
        last_t_ms: 100000,
        language: "python",
        source_code: "restored",
      };
      const recorder = new ReplayRecorder(
        "server-track",
        initial,
        transport,
        storage,
        now,
        Date.parse(session.started_at) + offset,
        session,
      );
      // When
      advance(500);
      recorder.change("restored more");
      await recorder.flush();
      // Then
      expect(transport.events.mock.calls[0][0][0]).toMatchObject({
        seq: 11,
        t_ms: 135500,
      });
    },
  );

  it("does not overwrite resumed pending edits with an old acknowledgement", async () => {
    // Given
    const { recorder, transport, storage, now, initial } = setup();
    let acknowledge!: () => void;
    transport.snapshot.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          acknowledge = resolve;
        }),
    );
    const oldFlight = recorder.flush();
    recorder.detach();
    const resumed = new ReplayRecorder(
      "player:task",
      initial,
      transport,
      storage,
      now,
      101000,
    );
    resumed.change("new pending edit");
    // When
    acknowledge();
    await oldFlight;
    // Then
    expect(JSON.parse(storage.getItem("player:task")!).sourceCode).toBe(
      "new pending edit",
    );
  });

  it("reconciles a stale Monaco change range against the actual model value", async () => {
    // Given
    const { recorder, transport } = setup();
    recorder.change("/");
    // When
    recorder.change("// next", [{ rangeOffset: 0, rangeLength: 5, text: "// next" }]);
    await recorder.flush();
    // Then
    expect(transport.events.mock.calls[0][0][1].payload).toEqual({
      range_offset: 1,
      range_length: 0,
      text: "/ next",
    });
  });

  it("preserves the initial pause and records Monaco changes in original order", async () => {
    // Given
    const { recorder, transport, advance } = setup();
    // When
    advance(5000);
    recorder.change("startAB", [{ rangeOffset: 5, rangeLength: 0, text: "AB" }]);
    advance(500);
    recorder.change("startA", [{ rangeOffset: 6, rangeLength: 1, text: "" }]);
    await recorder.flush();
    // Then
    expect(transport.snapshot.mock.calls[0][0]).toEqual({
      seq: 0,
      t_ms: 0,
      language: "python",
      source_code: "start",
    });
    expect(transport.events.mock.calls.flatMap(([events]) => events)).toEqual([
      {
        seq: 1,
        t_ms: 5000,
        event_type: "insert",
        payload: { range_offset: 5, range_length: 0, text: "AB" },
      },
      {
        seq: 2,
        t_ms: 5500,
        event_type: "delete",
        payload: { range_offset: 6, range_length: 1, text: "" },
      },
    ]);
    expect(transport.snapshot.mock.calls[1][0].source_code).toBe("startAB");
  });

  it("retries identical unacknowledged batches and preserves edits made during delivery", async () => {
    // Given
    const { recorder, transport } = setup();
    let reject!: (error: Error) => void;
    transport.events.mockImplementationOnce(
      () =>
        new Promise((_, no) => {
          reject = no;
        }),
    );
    recorder.change("first");
    // When
    const flight = recorder.flush();
    await vi.waitFor(() => expect(transport.events).toHaveBeenCalledOnce());
    recorder.change("second");
    reject(new Error("offline"));
    await expect(flight).rejects.toThrow("offline");
    await recorder.flush();
    // Then
    const calls = transport.events.mock.calls;
    expect(calls[1][0][0]).toEqual(calls[0][0][0]);
    expect(calls[1][0][1].payload.text).toBe("second");
    expect(recorder.state.sourceCode).toBe("second");
  });

  it("resumes the same track after reload without another initial snapshot", async () => {
    // Given
    const { recorder, transport, storage, now, initial, advance } = setup();
    advance(3000);
    recorder.change("persisted");
    await recorder.flush();
    // When
    const resumed = new ReplayRecorder(
      "player:task",
      initial,
      transport,
      storage,
      now,
      108000,
    );
    resumed.change("resumed");
    await resumed.flush();
    // Then
    expect(
      transport.snapshot.mock.calls.filter(([snapshot]) => snapshot.seq === 0),
    ).toHaveLength(1);
    const last = transport.events.mock.calls.at(-1)![0][0];
    expect(last.seq).toBe(2);
    expect(last.t_ms).toBe(8000);
    expect(resumed.state.sourceCode).toBe("resumed");
  });

  it("keeps distinct players and tasks independent", () => {
    // Given
    const { recorder, storage, transport, initial, now, advance } = setup();
    recorder.change("private first task");
    advance(9000);
    // When
    const second = new ReplayRecorder(
      "player:second",
      initial,
      transport,
      storage,
      now,
      109000,
    );
    const other = new ReplayRecorder(
      "other:task",
      initial,
      transport,
      storage,
      now,
      109000,
    );
    // Then
    expect(second.state.sourceCode).toBe("start");
    expect(other.state.sourceCode).toBe("start");
    expect(JSON.parse(storage.getItem("player:second")!).lastTimeMs).toBe(0);
  });

  it.each([401, 403])(
    "clears private pending operations after HTTP %s, including late changes",
    async (status) => {
      // Given
      const { recorder, transport, data } = setup();
      transport.snapshot.mockRejectedValueOnce(new ManagementError("denied", status));
      recorder.change("private");
      // When
      await expect(recorder.flush()).rejects.toThrow("denied");
      recorder.change("late private");
      await expect(recorder.flush()).rejects.toThrow();
      // Then
      expect(data.size).toBe(0);
      expect(recorder.state.sourceCode).toBe("");
      expect(transport.events).not.toHaveBeenCalled();
    },
  );

  it("orders multi-cursor edits by descending offset and retains undo/redo mutations", async () => {
    // Given
    const { recorder, transport } = setup();
    // When
    recorder.change("sAtarBt", [
      { rangeOffset: 1, rangeLength: 0, text: "A" },
      { rangeOffset: 4, rangeLength: 0, text: "B" },
    ]);
    recorder.change("start", [
      { rangeOffset: 1, rangeLength: 1, text: "" },
      { rangeOffset: 5, rangeLength: 1, text: "" },
    ]);
    recorder.change("sAtarBt", [
      { rangeOffset: 1, rangeLength: 0, text: "A" },
      { rangeOffset: 4, rangeLength: 0, text: "B" },
    ]);
    await recorder.flush();
    // Then
    expect(
      transport.events.mock.calls[0][0].map(
        (event: { payload: { range_offset: number } }) => event.payload.range_offset,
      ),
    ).toEqual([4, 1, 5, 1, 4, 1]);
  });

  it("records language switches and checkpoints the corresponding code", async () => {
    // Given
    const { recorder, transport, advance } = setup();
    // When
    advance(1000);
    recorder.language("go", "package main");
    await recorder.flush();
    // Then
    expect(transport.events.mock.calls[0][0][0]).toMatchObject({
      event_type: "language_switch",
      t_ms: 1000,
      payload: { language: "go" },
    });
    expect(transport.snapshot.mock.calls.at(-1)![0]).toMatchObject({
      language: "go",
      source_code: "package main",
    });
  });

  it("splits large Unicode pastes into payloads accepted by the API", async () => {
    // Given
    const { recorder, transport } = setup();
    const pasted = "😀\n".repeat(20000);
    // When
    recorder.change(pasted);
    await recorder.flush();
    // Then
    const events = transport.events.mock.calls.flatMap(([items]) => items);
    expect(events.length).toBeGreaterThan(1);
    expect(
      events.every(
        (event) =>
          new TextEncoder().encode(JSON.stringify(event.payload)).length <= 16 * 1024,
      ),
    ).toBe(true);
    expect(events.map((event) => event.payload.text).join("")).toBe(pasted);
  });
});
