import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getReplayRecording,
  openReplaySession,
  createMatchSubmission,
} from "@/entities/match/client";
import { ManagementError } from "@/shared/api/management";

function page(seq: number, nextCursor: number | null) {
  return {
    permissions: { can_view_replay: true, can_view_source_code: true },
    player: { id: "player-1", username: "alice", display_name: "Alice" },
    track: { user_id: "player-1", started_at: "2026-01-01T10:00:00Z", duration_ms: 5000 },
    timeline: {
      version: 2,
      duration_ms: 5000,
      events: [
        {
          user_id: "player-1",
          seq,
          t_ms: seq * 1000,
          type: "insert",
          payload: { range_offset: 0, range_length: 0, text: "code" },
        },
      ],
      snapshots:
        seq === 1
          ? [
              {
                user_id: "player-1",
                seq: 0,
                t_ms: 0,
                language: "python",
                source_code: "",
              },
            ]
          : [],
    },
    nextCursor,
  };
}
afterEach(() => vi.unstubAllGlobals());

describe("replay capture API", () => {
  it("preserves access status from Arena submissions used by the recorder", async () => {
    // Given
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json(
            { error: "denied" },
            { status: 401, headers: { "X-Request-ID": "arena-request" } },
          ),
        ),
    );
    // When
    const request = createMatchSubmission("match-id", {
      language: "python",
      languageVersion: "3.12",
      sourceCode: "pass",
    });
    // Then
    await expect(request).rejects.toMatchObject({
      status: 401,
      requestId: "arena-request",
    });
  });

  it.each([401, 403])(
    "preserves HTTP %s and request ID on a denied recording",
    async (status) => {
      // Given
      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockResolvedValue(
            Response.json(
              { error: "denied" },
              { status, headers: { "X-Request-ID": "replay-request" } },
            ),
          ),
      );
      // When
      const response = openReplaySession("/matches/id/replay", "player", {
        language: "python",
        source_code: "",
      });
      // Then
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining("/session?expectedOwnerId=player"),
        expect.anything(),
      );
      await expect(response).rejects.toMatchObject({
        name: "ManagementError",
        status,
        requestId: "replay-request",
      });
    },
  );

  it("loads every cursor page without duplicating snapshots", async () => {
    // Given
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json(page(1, 1)))
      .mockResolvedValueOnce(Response.json(page(2, null)));
    vi.stubGlobal("fetch", fetch);
    // When
    const recording = await getReplayRecording(
      "/tournaments/id/problems/task/replay?userId=player-1",
    );
    // Then
    expect(recording.timeline.events.map((event) => event.seq)).toEqual([1, 2]);
    expect(recording.timeline.snapshots).toHaveLength(1);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      expect.stringContaining("?userId=player-1&cursor=0"),
      expect.stringContaining("?userId=player-1&cursor=1"),
    ]);
  });

  it("discards partial private data when a later page loses access", async () => {
    // Given
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(page(1, 1)))
        .mockResolvedValueOnce(Response.json({ error: "denied" }, { status: 403 })),
    );
    // When
    const recording = getReplayRecording("/recording");
    // Then
    await expect(recording).rejects.toBeInstanceOf(ManagementError);
  });

  it("rejects cursors that do not advance", async () => {
    // Given
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(page(1, 0))));
    // When
    const recording = getReplayRecording("/recording");
    // Then
    await expect(recording).rejects.toThrow("Invalid replay page");
  });
});
