import { beforeEach, describe, expect, it, vi } from "vitest";
import { getOwnContestSolution } from "@/entities/challenge/client";
import { ManagementError, managementRequest } from "@/shared/api/management";
import { createTaskSubmissionFixture } from "@/test/features/challenge-execution/model/fixtures";

vi.mock("@/shared/api/management", async (original) => ({
  ...(await original<object>()),
  managementRequest: vi.fn(),
}));
const submission = createTaskSubmissionFixture({
  id: "submission",
  taskId: "task-1",
  userId: "alice",
  tournamentId: "cup",
  sourceCode: "function Solve() { return true; }",
});
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(managementRequest).mockResolvedValue({
    task: { submissionHistory: [submission] },
  });
});

describe("owned contest source API", () => {
  it("uses existing owner task detail and keeps exact source and resource metrics", async () => {
    // Given
    const signal = new AbortController().signal;

    // When
    const solution = await getOwnContestSolution(
      "cup",
      "task-1",
      "submission",
      "alice",
      signal,
    );

    // Then
    expect(solution).toMatchObject({
      id: "submission",
      sourceCode: submission.sourceCode,
      userId: "alice",
      tournamentId: "cup",
    });
    expect(managementRequest).toHaveBeenCalledWith("/tasks/id/task-1", { signal });
  });
  it.each([
    { userId: "bob" },
    { tournamentId: "other" },
    { taskId: "other-task" },
    { matchId: "duel" },
    { tournamentId: undefined },
    { sourceCode: "" },
  ])("rejects inaccessible scope or unavailable code: %j", async (overrides) => {
    // Given
    vi.mocked(managementRequest).mockResolvedValue({
      task: { submissionHistory: [{ ...submission, ...overrides }] },
    });

    // When
    const request = getOwnContestSolution("cup", "task-1", "submission", "alice");

    // Then
    await expect(request).rejects.toMatchObject({ status: 404 });
  });
  it.each([401, 403])("preserves access HTTP %s and request ID", async (status) => {
    // Given
    const error = new ManagementError("Denied", status, undefined, "request-id");
    vi.mocked(managementRequest).mockRejectedValue(error);

    // When
    const request = getOwnContestSolution("cup", "task-1", "submission", "alice");

    // Then
    await expect(request).rejects.toBe(error);
  });
});
