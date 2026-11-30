import type { PracticeSubmission, PracticeSummary } from "@/entities/viewer";

export function createPracticeSummaryFixture(
  overrides: Partial<PracticeSummary> = {},
): PracticeSummary {
  return {
    totals: { submissions: 0, attemptedTasks: 0, solvedTasks: 0 },
    byDifficulty: [{ key: "easy", attemptedTasks: 0, solvedTasks: 0, availableTasks: 8 }],
    byCategory: [
      { key: "Strings", attemptedTasks: 0, solvedTasks: 0, availableTasks: 4 },
    ],
    byLanguage: [],
    ...overrides,
  };
}

export function createPracticeSubmissionFixture(
  overrides: Partial<PracticeSubmission> = {},
): PracticeSubmission {
  return {
    submissionId: "submission-1",
    taskSlug: "mirror-log",
    taskTitle: "Mirror Log",
    difficulty: "easy",
    language: "javascript",
    languageVersion: "24",
    status: "finished",
    verdict: "accepted",
    submittedAt: "2026-11-30T12:00:00Z",
    ...overrides,
  };
}

export function createRepeatedPracticeFixture() {
  return {
    summary: createPracticeSummaryFixture({
      totals: { submissions: 3, attemptedTasks: 1, solvedTasks: 1 },
      byDifficulty: [
        { key: "easy", attemptedTasks: 1, solvedTasks: 1, availableTasks: 8 },
      ],
      byCategory: [
        { key: "Strings", attemptedTasks: 1, solvedTasks: 1, availableTasks: 4 },
      ],
      byLanguage: [
        {
          language: "javascript",
          submissions: 2,
          acceptedSubmissions: 1,
          attemptedTasks: 1,
          solvedTasks: 1,
        },
        {
          language: "python",
          submissions: 1,
          acceptedSubmissions: 1,
          attemptedTasks: 1,
          solvedTasks: 1,
        },
      ],
    }),
    items: [
      createPracticeSubmissionFixture({ submissionId: "repeat-3" }),
      createPracticeSubmissionFixture({
        submissionId: "repeat-2",
        language: "python",
        languageVersion: "3.12",
        submittedAt: "2026-11-29T11:00:00Z",
      }),
      createPracticeSubmissionFixture({
        submissionId: "repeat-1",
        verdict: "wrong_answer",
        submittedAt: "2026-11-28T10:00:00Z",
      }),
    ],
  };
}
