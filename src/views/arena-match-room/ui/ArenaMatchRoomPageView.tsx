"use client";

import { ReplayCaptureNotice } from "@/features/match-replay/ui/ReplayCaptureNotice";

import Link from "next/link";
import { useState } from "react";
import { startMatch } from "@/entities/match/client";
import { useArenaRoomState } from "@/features/arena-room";
import { Container } from "@/shared/ui/Container";
import { Button } from "@/shared/ui/Button";
import { useSurrenderConfirm } from "../model/useSurrenderConfirm";
import { ArenaMatchFinishedOverlay } from "./ArenaMatchFinishedOverlay";
import { ArenaRoomHeaderBar } from "./ArenaRoomHeaderBar";
import { ArenaRoomProblemPanel } from "./ArenaRoomProblemPanel";
import { ArenaRoomScoreStrip } from "./ArenaRoomScoreStrip";
import { ArenaSurrenderConfirmDialog } from "./ArenaSurrenderConfirmDialog";
import { ArenaRoomWorkspaceShell } from "./ArenaRoomWorkspaceShell";

type Props = {
  matchId: string;
};

export function ArenaMatchRoomPageView({ matchId }: Props) {
  const {
    viewerId,
    loadState,
    errorMessage,
    match,
    challenge,
    selectedLanguage,
    currentCode,
    submissionStatus,
    outputMessage,
    replayCaptureError,
    takeOverReplay,
    isReplayInitializing,
    activeWorkspaceTab,
    ownSubmission,
    isSubmitting,
    isSurrendering,
    selfScore,
    opponentScore,
    selfAttempts,
    opponentAttempts,
    selfSolved,
    opponentSolved,
    setActiveWorkspaceTab,
    setSelectedLanguage,
    setCurrentCode,
    submitSolution,
    surrenderMatch,
    refreshMatch,
  } = useArenaRoomState(matchId);
  const [isAccepting, setIsAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState("");
  const {
    isDialogOpen: isSurrenderDialogOpen,
    openDialog: openSurrenderDialog,
    closeDialog: closeSurrenderDialog,
    confirmSurrender,
  } = useSurrenderConfirm({
    canSurrender: match?.status === "running",
    isSurrendering,
    onSurrender: () => {
      void surrenderMatch();
    },
  });

  if (loadState === "loading") {
    return (
      <section className="challenge-page py-8 sm:py-10">
        <Container>
          <div className="challenge-panel-soft h-36 animate-pulse rounded-2xl" />
          <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="challenge-panel-soft h-120 animate-pulse rounded-2xl" />
            <div className="challenge-panel-soft h-120 animate-pulse rounded-2xl" />
          </div>
        </Container>
      </section>
    );
  }

  if (
    loadState === "error" ||
    !challenge ||
    !match ||
    !selectedLanguage ||
    match.status === "cancelled"
  ) {
    return (
      <section className="challenge-page py-10">
        <Container>
          <div className="challenge-panel mx-auto max-w-2xl rounded-2xl p-6 text-center sm:p-8">
            <h1 className="text-3xl font-semibold tracking-[-0.04em] text-(--app-text-strong)">
              Arena room unavailable
            </h1>
            <p className="mt-3 text-[15px] leading-7 text-(--app-text-muted)">
              {match?.status === "cancelled"
                ? "This match was cancelled."
                : (errorMessage ?? "Unable to open this match room right now.")}
            </p>
            <Link
              href="/arena"
              className="challenge-focus-ring mt-6 inline-flex h-11 items-center justify-center rounded-xl border border-(--app-option-active-border) bg-(--app-option-active-bg) px-4 text-[13px] font-semibold text-(--app-text-strong)"
            >
              Back to arena
            </Link>
          </div>
        </Container>
      </section>
    );
  }

  const isPlayer1 = viewerId === match.player1Id;
  const opponentId = isPlayer1 ? match.player2Id : match.player1Id;
  if (match.status === "pending") {
    const viewerReady = isPlayer1 ? match.player1Ready : match.player2Ready;
    const readyDeadlineAt = match.readyDeadlineAt;
    async function confirmReady() {
      setIsAccepting(true);
      setAcceptError("");
      try {
        await startMatch(matchId);
        await refreshMatch();
      } catch {
        setAcceptError(
          "Could not confirm readiness. Check whether the match is still open.",
        );
      } finally {
        setIsAccepting(false);
      }
    }
    return (
      <section className="challenge-page py-10">
        <Container>
          <div className="challenge-panel mx-auto max-w-2xl space-y-4 rounded-2xl p-6 text-center sm:p-8">
            <h1 className="text-3xl font-semibold">Match ready</h1>
            <p>
              {viewerReady
                ? "Waiting for your opponent."
                : "Confirm readiness to join the match."}
            </p>
            {readyDeadlineAt && (
              <p>
                Ready by{" "}
                <time dateTime={readyDeadlineAt}>
                  {new Intl.DateTimeFormat(undefined, {
                    dateStyle: "medium",
                    timeStyle: "medium",
                  }).format(new Date(readyDeadlineAt))}
                </time>
              </p>
            )}
            {!viewerReady && (
              <Button disabled={isAccepting} onClick={() => void confirmReady()}>
                {isAccepting ? "Confirming…" : "Confirm readiness"}
              </Button>
            )}
            {acceptError && <p role="alert">{acceptError}</p>}
          </div>
        </Container>
      </section>
    );
  }

  return (
    <section className="challenge-page relative overflow-hidden py-4 sm:py-5 lg:py-6">
      <div
        aria-hidden
        className="app-motion-decorative challenge-grid-layer pointer-events-none absolute inset-0 opacity-30"
      />
      <div
        aria-hidden
        className="app-motion-decorative pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,transparent,rgba(8,12,24,0.14)_100%)]"
      />

      <Container className="relative max-w-none 2xl:max-w-470">
        <ArenaRoomHeaderBar
          matchId={match.id}
          opponentId={opponentId}
          status={match.status}
          isSurrendering={isSurrendering}
          onSurrenderClick={openSurrenderDialog}
        />

        <ArenaRoomScoreStrip
          selfScore={selfScore}
          opponentScore={opponentScore}
          selfAttempts={selfAttempts}
          opponentAttempts={opponentAttempts}
          selfSolved={selfSolved}
          opponentSolved={opponentSolved}
        />
        <ReplayCaptureNotice
          error={replayCaptureError}
          initializing={isReplayInitializing}
          onTakeOver={takeOverReplay}
        />

        <div className="grid min-h-[calc(100dvh-11rem)] gap-3 lg:grid-cols-[minmax(22rem,45%)_minmax(24rem,1fr)]">
          <ArenaRoomProblemPanel challenge={challenge} />
          <ArenaRoomWorkspaceShell
            challenge={challenge}
            selectedLanguage={selectedLanguage}
            currentCode={currentCode}
            submissionStatus={submissionStatus}
            outputMessage={outputMessage}
            activeWorkspaceTab={activeWorkspaceTab}
            ownSubmission={ownSubmission}
            isSubmitting={isSubmitting}
            isReplayInitializing={isReplayInitializing}
            setActiveWorkspaceTab={setActiveWorkspaceTab}
            setSelectedLanguage={setSelectedLanguage}
            setCurrentCode={setCurrentCode}
            submitSolution={submitSolution}
          />
        </div>
      </Container>

      <ArenaSurrenderConfirmDialog
        isOpen={isSurrenderDialogOpen}
        isSurrendering={isSurrendering}
        onClose={closeSurrenderDialog}
        onConfirm={confirmSurrender}
      />

      {match.status === "finished" ? (
        <ArenaMatchFinishedOverlay match={match} viewerId={viewerId} />
      ) : null}
    </section>
  );
}
