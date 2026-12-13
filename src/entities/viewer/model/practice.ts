import { isRecord } from "@/shared/api/management";

export type PracticeTaskCounts = {
  key: string;
  attemptedTasks: number;
  solvedTasks: number;
  availableTasks: number;
};

export type PracticeLanguageCounts = {
  language: string;
  submissions: number;
  acceptedSubmissions: number;
  attemptedTasks: number;
  solvedTasks: number;
};

export type PracticeSummary = {
  totals: { submissions: number; attemptedTasks: number; solvedTasks: number };
  byDifficulty: PracticeTaskCounts[];
  byCategory: PracticeTaskCounts[];
  byLanguage: PracticeLanguageCounts[];
};

export type PracticeSubmission = {
  submissionId: string;
  taskSlug: string;
  taskTitle: string;
  difficulty: string;
  language: string;
  languageVersion: string;
  status: string;
  verdict: string | null;
  submittedAt: string;
};

export type PracticeSubmissionPage = {
  items: PracticeSubmission[];
  nextCursor?: string;
};

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isTaskCounts(value: unknown): value is PracticeTaskCounts {
  return (
    isRecord(value) &&
    typeof value.key === "string" &&
    isCount(value.attemptedTasks) &&
    isCount(value.solvedTasks) &&
    isCount(value.availableTasks)
  );
}

function isLanguageCounts(value: unknown): value is PracticeLanguageCounts {
  return (
    isRecord(value) &&
    typeof value.language === "string" &&
    isCount(value.submissions) &&
    isCount(value.acceptedSubmissions) &&
    isCount(value.attemptedTasks) &&
    isCount(value.solvedTasks)
  );
}

export function isPracticeSummary(value: unknown): value is PracticeSummary {
  return (
    isRecord(value) &&
    isRecord(value.totals) &&
    isCount(value.totals.submissions) &&
    isCount(value.totals.attemptedTasks) &&
    isCount(value.totals.solvedTasks) &&
    Array.isArray(value.byDifficulty) &&
    value.byDifficulty.every(isTaskCounts) &&
    Array.isArray(value.byCategory) &&
    value.byCategory.every(isTaskCounts) &&
    Array.isArray(value.byLanguage) &&
    value.byLanguage.every(isLanguageCounts)
  );
}

function isSubmission(value: unknown): value is PracticeSubmission {
  return (
    isRecord(value) &&
    [
      value.submissionId,
      value.taskSlug,
      value.taskTitle,
      value.difficulty,
      value.language,
      value.languageVersion,
      value.status,
    ].every((field) => typeof field === "string") &&
    (value.verdict === null || typeof value.verdict === "string") &&
    typeof value.submittedAt === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      value.submittedAt,
    ) &&
    Number.isFinite(Date.parse(value.submittedAt))
  );
}

export function isPracticeSubmissionPage(
  value: unknown,
): value is PracticeSubmissionPage {
  return (
    isRecord(value) &&
    Array.isArray(value.items) &&
    value.items.every(isSubmission) &&
    (value.nextCursor === undefined || typeof value.nextCursor === "string")
  );
}
