"use client";

import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Challenge, ChallengeLanguage } from "@/entities/challenge";
import {
  useChallengeExecution,
  type ContestExecutionContext,
} from "@/features/challenge-execution";
import {
  clamp,
  getInitialChallengeLanguage,
  getInitialCodeByLanguage,
  type ChallengeProblemTab,
  type WorkspaceTab,
} from "./workspace";
import { ContestDraftContext } from "./ContestDraftProvider";
import { useReplayCapture } from "@/features/match-replay/model/capture/useReplayCapture";
import type { EditorChange } from "@/features/match-replay/model/capture/recorder";
import { isManagementAccessError } from "@/shared/api/management";

export function useChallengeWorkspaceState(
  challenge: Challenge,
  contest?: ContestExecutionContext,
) {
  const contestDrafts = useContext(ContestDraftContext);
  const draftKey = contest ? `${contest.tournamentId}:${challenge.taskId}` : null;
  const savedDraft = draftKey ? contestDrafts?.read(draftKey) : undefined;
  const shellRef = useRef<HTMLDivElement | null>(null);
  const [leftPanelWidth, setLeftPanelWidth] = useState(43);
  const [problemTab, setProblemTab] = useState<ChallengeProblemTab>("description");
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>("testcases");
  const [customInput, setCustomInput] = useState("");

  const initialLanguage = useMemo(
    () => getInitialChallengeLanguage(challenge),
    [challenge],
  );
  const [selectedLanguage, setSelectedLanguage] = useState<ChallengeLanguage>(
    savedDraft && challenge.supportedLanguages.includes(savedDraft.language)
      ? savedDraft.language
      : initialLanguage,
  );
  const [codeByLanguage, setCodeByLanguage] = useState(() => ({
    ...getInitialCodeByLanguage(challenge),
    ...savedDraft?.codeByLanguage,
  }));

  const currentCode = codeByLanguage[selectedLanguage] ?? "";
  const replay = useReplayCapture({
    scopePath: `/tournaments/${encodeURIComponent(contest?.tournamentId ?? "")}/problems/${encodeURIComponent(challenge.taskId)}/replay`,
    viewerId: contest?.replay?.viewerId ?? null,
    enabled: contest?.replay?.enabled ?? false,
    recover: contest?.replay?.recover,
    language: selectedLanguage,
    sourceCode: currentCode,
    onAccessError: contest?.onSubmissionError,
    onRestore: (language, sourceCode, drafts) => {
      if (!challenge.supportedLanguages.includes(language as ChallengeLanguage)) return;
      setSelectedLanguage(language as ChallengeLanguage);
      setCodeByLanguage((current) => ({
        ...current,
        ...Object.fromEntries(
          Object.entries(drafts).filter(([id]) =>
            challenge.supportedLanguages.includes(id as ChallengeLanguage),
          ),
        ),
        [language]: sourceCode,
      }));
    },
  });
  useEffect(() => {
    if (draftKey)
      contestDrafts?.write(draftKey, { language: selectedLanguage, codeByLanguage });
  }, [draftKey, contestDrafts, selectedLanguage, codeByLanguage]);
  const workspaceStyle = {
    "--challenge-left-panel": `${leftPanelWidth}%`,
  } as CSSProperties;

  const { executionStatus, outputMessage, isBusy, submissions, handleAction } =
    useChallengeExecution({
      challenge: {
        taskId: challenge.taskId,
        languageVersions: challenge.languageVersions,
        submissionHistory: challenge.submissionHistory,
      },
      selectedLanguage,
      sourceCode: currentCode,
      customInput,
      onOpenConsole: () => setWorkspaceTab("console"),
      ...(contest ? { contest } : {}),
      ...(contest?.replay?.enabled
        ? {
            replay: {
              beginAction: (action: "run" | "submit") => {
                const recording = replay.recorder.current;
                const actionId = crypto.randomUUID();
                const correlation = recording?.action(action, actionId);
                void recording?.finish().catch(() => {});
                return {
                  correlation: correlation
                    ? { ...correlation, tournament_id: contest.tournamentId }
                    : undefined,
                  failed: (error: unknown) => {
                    if (isManagementAccessError(error)) recording?.revoke();
                  },
                  created: (executionId: string) => {
                    recording?.bindExecution(action, actionId, executionId);
                    void recording?.flush().catch(() => {});
                  },
                  settled: (result: { id: string; verdict?: string; status: string }) => {
                    recording?.verdict(actionId, result.id, result);
                    void recording?.finish().catch(() => {});
                  },
                };
              },
            },
          }
        : {}),
    });

  function handleLanguageChange(language: ChallengeLanguage) {
    replay.recorder.current?.language(
      language,
      codeByLanguage[language] ?? challenge.starterCodeByLanguage[language] ?? "",
    );
    setSelectedLanguage(language);
    setCodeByLanguage((currentCodeByLanguage) => ({
      ...currentCodeByLanguage,
      [language]:
        currentCodeByLanguage[language] ??
        challenge.starterCodeByLanguage[language] ??
        "",
    }));
  }

  function handleCodeChange(value: string, changes?: readonly EditorChange[]) {
    replay.recorder.current?.change(value, changes);
    setCodeByLanguage((currentCodeByLanguage) => ({
      ...currentCodeByLanguage,
      [selectedLanguage]: value,
    }));
  }

  function handleResizeStart(event: ReactPointerEvent<HTMLButtonElement>) {
    event.preventDefault();

    const onPointerMove = (moveEvent: PointerEvent) => {
      const shell = shellRef.current;

      if (!shell) {
        return;
      }

      const rect = shell.getBoundingClientRect();
      const nextWidth = ((moveEvent.clientX - rect.left) / rect.width) * 100;
      setLeftPanelWidth(clamp(nextWidth, 34, 58));
    };

    const onPointerUp = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp, { once: true });
  }

  return {
    currentCode,
    customInput,
    executionStatus,
    handleAction,
    handleCodeChange,
    handleLanguageChange,
    handleResizeStart,
    isBusy,
    isReplayInitializing: replay.initializing,
    replayError: replay.error,
    takeOverReplay: replay.takeOver,
    outputMessage,
    problemTab,
    selectedLanguage,
    setCustomInput,
    setProblemTab,
    setWorkspaceTab,
    shellRef,
    submissions,
    workspaceStyle,
    workspaceTab,
  };
}
