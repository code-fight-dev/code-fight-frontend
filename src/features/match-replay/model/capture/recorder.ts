import type {
  ReplayCaptureEvent,
  ReplayCaptureSnapshot,
  ReplaySession,
} from "@/entities/match/client";
import { isManagementAccessError, ManagementError } from "@/shared/api/management";

export type EditorChange = {
  rangeOffset: number;
  rangeLength: number;
  text: string;
  operation?: "undo" | "redo";
};

function resolveChanges(
  previous: string,
  next: string,
  changes?: readonly EditorChange[],
): EditorChange[] {
  const ordered = [...(changes ?? [])].sort((a, b) => b.rangeOffset - a.rangeOffset);
  let applied = previous;
  for (const change of ordered) {
    if (
      change.rangeOffset > applied.length ||
      change.rangeOffset + change.rangeLength > applied.length
    )
      break;
    applied =
      applied.slice(0, change.rangeOffset) +
      change.text +
      applied.slice(change.rangeOffset + change.rangeLength);
  }
  if (ordered.length && applied === next) return ordered;
  // Controlled Monaco updates and EOL normalization can precede the change callback.
  // Reconcile against the actual model value instead of persisting an invalid range.
  let start = 0;
  while (
    start < previous.length &&
    start < next.length &&
    previous[start] === next[start]
  )
    start++;
  if (start > 0 && /[\uD800-\uDBFF]/.test(previous[start - 1])) start--;
  let end = previous.length;
  let nextEnd = next.length;
  while (end > start && nextEnd > start && previous[end - 1] === next[nextEnd - 1]) {
    end--;
    nextEnd--;
  }
  if (end < previous.length && /[\uDC00-\uDFFF]/.test(previous[end])) {
    end++;
    nextEnd++;
  }
  return [
    {
      rangeOffset: start,
      rangeLength: end - start,
      text: next.slice(start, nextEnd),
      operation: changes?.[0]?.operation,
    },
  ];
}
type Operation = { event: ReplayCaptureEvent } | { snapshot: ReplayCaptureSnapshot };
type Recording = {
  version: 1;
  openedAt: number;
  seq: number;
  lastTimeMs: number;
  language: string;
  sourceCode: string;
  drafts?: Record<string, string>;
  checkpointSeq: number;
  checkpointTimeMs: number;
  pending: Operation[];
};
type Transport = {
  events: (events: ReplayCaptureEvent[]) => Promise<unknown>;
  snapshot: (snapshot: ReplayCaptureSnapshot) => Promise<unknown>;
};

export class ReplayRecorder {
  private recording: Recording;
  private flight: Promise<void> | null = null;
  private stopped = false;
  private detached = false;
  private failure: unknown = null;
  private anchor: number;
  private elapsed: number;

  constructor(
    private key: string,
    initial: { language: string; sourceCode: string },
    private transport: Transport,
    private storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
    private monotonicNow = () => performance.now(),
    wallNow = Date.now(),
    session?: ReplaySession,
  ) {
    this.recording = {
      version: 1,
      openedAt: wallNow,
      seq: 0,
      lastTimeMs: 0,
      ...initial,
      drafts: { [initial.language]: initial.sourceCode },
      checkpointSeq: 0,
      checkpointTimeMs: 0,
      pending: [
        {
          snapshot: {
            seq: 0,
            t_ms: 0,
            language: initial.language,
            source_code: initial.sourceCode,
          },
        },
      ],
    };
    try {
      const saved = this.storage.getItem(key);
      if (saved) {
        const parsed: Recording & { acknowledged?: unknown } = JSON.parse(saved);
        delete parsed.acknowledged;
        if (
          parsed.version === 1 &&
          Array.isArray(parsed.pending) &&
          Number.isSafeInteger(parsed.seq) &&
          parsed.seq >= 0 &&
          Number.isFinite(parsed.openedAt) &&
          Number.isFinite(parsed.lastTimeMs) &&
          typeof parsed.sourceCode === "string" &&
          typeof parsed.language === "string"
        ) {
          this.recording = parsed;
        }
      }
    } catch {
      /* Recording continues in memory when browser storage is unavailable. */
    }
    if (session) {
      if (
        (this.recording.seq < session.last_seq &&
          !this.recording.pending.some((operation) => "event" in operation)) ||
        this.recording.openedAt !== Date.parse(session.started_at)
      ) {
        this.recording = {
          version: 1,
          openedAt: Date.parse(session.started_at),
          seq: session.last_seq,
          lastTimeMs: session.last_t_ms,
          language: session.language,
          sourceCode: session.source_code,
          drafts: session.drafts,
          checkpointSeq: session.last_seq,
          checkpointTimeMs: session.last_t_ms,
          pending: [],
        };
      } else {
        this.recording.pending = this.recording.pending.filter((operation) =>
          "event" in operation ? true : operation.snapshot.seq > 0,
        );
      }
    }
    this.anchor = monotonicNow();
    this.recording.drafts = {
      ...session?.drafts,
      ...this.recording.drafts,
      [this.recording.language]: this.recording.sourceCode,
    };
    this.elapsed = Math.max(
      this.recording.lastTimeMs,
      session?.elapsed_ms ?? wallNow - this.recording.openedAt,
    );
    this.persist();
  }

  get state() {
    return {
      language: this.recording.language,
      sourceCode: this.recording.sourceCode,
      drafts: { ...this.recording.drafts },
    };
  }

  private time() {
    return Math.max(
      this.recording.lastTimeMs,
      Math.round(this.elapsed + this.monotonicNow() - this.anchor),
    );
  }

  private persist() {
    if (this.stopped || this.detached) return;
    try {
      this.storage.setItem(this.key, JSON.stringify(this.recording));
    } catch {
      /* Unacknowledged operations remain in memory for the next flush. */
    }
  }

  private append(
    type: ReplayCaptureEvent["event_type"],
    payload: Record<string, unknown>,
    tMs: number,
  ) {
    this.recording.pending.push({
      event: { seq: ++this.recording.seq, t_ms: tMs, event_type: type, payload },
    });
    this.recording.lastTimeMs = tMs;
  }

  change(sourceCode: string, changes?: readonly EditorChange[]) {
    if (this.stopped || this.detached) return;
    if (sourceCode === this.recording.sourceCode) return;
    const tMs = this.time();
    // Monaco offsets in a multi-cursor event refer to the same previous model.
    const edits = resolveChanges(this.recording.sourceCode, sourceCode, changes);
    for (const edit of edits) {
      // Split large pastes below the API's 16 KiB UTF-8 payload limit.
      const parts = edit.text.match(/[\s\S]{1,1000}/gu) ?? [""];
      let offset = edit.rangeOffset;
      parts.forEach((text, index) => {
        const length = index === 0 ? edit.rangeLength : 0;
        this.append(
          length ? (text ? "replace" : "delete") : "insert",
          {
            range_offset: offset,
            range_length: length,
            text,
            ...(edit.operation ? { operation: edit.operation } : {}),
          },
          tMs,
        );
        offset += text.length;
      });
    }
    this.recording.sourceCode = sourceCode;
    this.recording.drafts![this.recording.language] = sourceCode;
    if (
      this.recording.seq - this.recording.checkpointSeq >= 100 ||
      tMs - this.recording.checkpointTimeMs >= 3000
    )
      this.checkpoint(tMs);
    this.persist();
  }

  language(language: string, sourceCode: string) {
    if (this.stopped || this.detached || language === this.recording.language) return;
    this.append("language_switch", { language }, this.time());
    this.recording.language = language;
    this.change(sourceCode);
    this.recording.drafts![language] = sourceCode;
    this.checkpoint(this.recording.lastTimeMs);
    this.persist();
  }

  private checkpoint(tMs: number) {
    if (this.recording.checkpointSeq === this.recording.seq) return;
    this.recording.pending.push({
      snapshot: {
        seq: this.recording.seq,
        t_ms: tMs,
        language: this.recording.language,
        source_code: this.recording.sourceCode,
      },
    });
    this.recording.checkpointSeq = this.recording.seq;
    this.recording.checkpointTimeMs = tMs;
  }

  action(type: "run" | "submit", actionId: string) {
    if (this.stopped || this.detached) return;
    const time = this.time();
    this.append(type, { action_id: actionId }, time);
    this.persist();
    return { action_id: actionId, t_ms: time };
  }

  bindExecution(type: "run" | "submit", actionId: string, executionId: string) {
    if (this.stopped || this.detached) return;
    this.append(type, { action_id: actionId, execution_id: executionId }, this.time());
    this.persist();
  }

  verdict(
    actionId: string,
    executionId: string,
    result: { verdict?: string; status: string },
  ) {
    if (this.stopped || this.detached || (!result.verdict && result.status !== "failed"))
      return;
    this.append(
      "verdict",
      {
        action_id: actionId,
        execution_id: executionId,
        status: result.status,
        ...(result.verdict ? { verdict: result.verdict } : {}),
      },
      this.time(),
    );
    this.persist();
  }

  flush(): Promise<void> {
    if (this.detached) return Promise.resolve();
    if (this.stopped)
      return Promise.reject(
        this.failure ?? new Error("Replay recording is no longer available."),
      );
    if (this.flight) return this.flight;
    this.flight = this.drain()
      .catch((error: unknown) => {
        if (isManagementAccessError(error)) this.revoke();
        throw error;
      })
      .finally(() => {
        this.flight = null;
      });
    return this.flight;
  }

  finish() {
    if (this.detached) return Promise.resolve();
    if (!this.stopped) this.checkpoint(this.recording.lastTimeMs);
    this.persist();
    return this.flush();
  }

  detach() {
    // A previous page's acknowledgement must not overwrite a resumed queue.
    this.detached = true;
  }

  private async drain(): Promise<void> {
    try {
      while (!this.stopped && this.recording.pending.length) {
        const first = this.recording.pending[0];
        let count = 1;
        if ("snapshot" in first) {
          await this.transport.snapshot(first.snapshot);
        } else {
          const events = [first.event];
          let bytes = JSON.stringify(first.event).length;
          for (const next of this.recording.pending.slice(1)) {
            if (!("event" in next) || events.length >= 200) break;
            bytes += JSON.stringify(next.event).length;
            if (bytes > 12000) break;
            events.push(next.event);
          }
          count = events.length;
          await this.transport.events(events);
        }
        if (this.stopped || this.detached) return;
        this.recording.pending.splice(0, count);
        this.persist();
      }
    } catch (error) {
      this.failure = error;
      if (isManagementAccessError(error)) this.revoke();
      // A sequence conflict must not be retried with a different payload.
      else if (
        error instanceof ManagementError &&
        error.status >= 400 &&
        error.status < 500 &&
        error.status !== 429
      )
        this.stopped = true;
      throw error;
    }
  }

  revoke() {
    this.stopped = true;
    this.recording.pending = [];
    this.recording.sourceCode = "";
    this.recording.drafts = {};
    if (this.detached) return;
    try {
      this.storage.removeItem(this.key);
    } catch {
      /* Storage may be disabled. */
    }
  }
}
