import { describe, expect, it } from "vitest";
import { formatContestPenalty } from "@/entities/tournament";

describe("contest penalty presentation", () => {
  it.each([
    [undefined, "—"],
    [null, "—"],
    [0, "0m 00s"],
    [15, "0m 15s"],
    [60, "1m 00s"],
    [65, "1m 05s"],
    [1247, "20m 47s"],
    [9876, "164m 36s"],
  ])("formats server seconds %s as %s", (seconds, label) => {
    // When
    const penalty = formatContestPenalty(seconds);

    // Then
    expect(penalty).toBe(label);
  });
});
