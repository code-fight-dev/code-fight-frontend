import type { ChallengeLanguage, TaskSubmissionSummary } from "@/entities/challenge";

export type ChallengeExecutionAction = "run" | "submit";

export type ChallengeExecutionUiStatus =
  | "idle"
  | "running"
  | "ran"
  | "submitted"
  | "error";

export type ChallengeExecutionSlice = {
  taskId: string;
  languageVersions: Partial<Record<ChallengeLanguage, string>>;
  submissionHistory: TaskSubmissionSummary[];
};

export type UseChallengeExecutionParams = {
  challenge: ChallengeExecutionSlice;
  selectedLanguage: ChallengeLanguage;
  sourceCode: string;
  customInput: string;
  onOpenConsole: () => void;
  contest?: ContestExecutionContext;
  replay?: {
    beginAction: (action: ChallengeExecutionAction) => {
      correlation?: { action_id: string; t_ms: number; tournament_id?: string };
      created: (executionId: string) => void;
      settled: (result: { id: string; verdict?: string; status: string }) => void;
      failed?: (error: unknown) => void;
    };
  };
};

export type ContestExecutionContext = {
  replay?: { viewerId: string; enabled: boolean; recover?: boolean };
  tournamentId: string;
  canSubmit: boolean;
  onSubmissionError: (error: unknown) => void;
  onSubmissionSettled?: () => void;
};

export type UseChallengeExecutionResult = {
  executionStatus: ChallengeExecutionUiStatus;
  outputMessage: string;
  isBusy: boolean;
  submissions: TaskSubmissionSummary[];
  handleAction: (action: ChallengeExecutionAction) => void;
};
