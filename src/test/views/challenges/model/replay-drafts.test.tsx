import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openReplaySession } from "@/entities/match/client";
import { useChallengeWorkspaceState } from "@/views/challenges/model/useChallengeWorkspaceState";
import { createChallengeFixture } from "@/test/fixtures/challenge";

import { installReplayOwnership } from "@/test/helpers/replay-ownership";
let restoreOwnership: () => void;
afterEach(() => restoreOwnership());

vi.mock("@/entities/match/client", () => ({ openReplaySession: vi.fn() }));
vi.mock("@/shared/api/management", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@/shared/api/management")),
  managementRequest: vi.fn().mockResolvedValue({}),
}));
vi.mock("@/features/challenge-execution", () => ({
  useChallengeExecution: () => ({
    isBusy: false,
    submissions: [],
    handleAction: vi.fn(),
  }),
}));
beforeEach(() => {
  vi.clearAllMocks();
  restoreOwnership = installReplayOwnership();
  localStorage.clear();
});

describe("contest editor language drafts", () => {
  it("restores independent C, C++ and C# drafts from a shared problem replay", async () => {
    // Given
    const challenge = createChallengeFixture({
      supportedLanguages: ["cpp", "csharp", "c"],
      languageVersions: { cpp: "20", csharp: "12.0", c: "23" },
      starterCodeByLanguage: {
        cpp: "int main() {}",
        csharp: "class Program {}",
        c: "int main(void) {}",
      },
    });
    const contest = {
      tournamentId: "contest",
      canSubmit: true,
      onSubmissionError: vi.fn(),
      replay: { viewerId: "player", enabled: true },
    };
    const drafts = { c: "int cDraft;", cpp: "", csharp: "class Draft {}" };
    vi.mocked(openReplaySession).mockResolvedValue({
      version: 2,
      started_at: "2026-01-01T10:00:00Z",
      elapsed_ms: 5000,
      last_seq: 6,
      last_t_ms: 4000,
      language: "c",
      source_code: drafts.c,
      drafts,
    });

    // When
    const { result } = renderHook(() => useChallengeWorkspaceState(challenge, contest));
    await waitFor(() => expect(result.current.isReplayInitializing).toBe(false));

    // Then
    expect(result.current.selectedLanguage).toBe("c");
    expect(result.current.currentCode).toBe(drafts.c);

    // When
    act(() => result.current.handleCodeChange("int updated;"));
    act(() => result.current.handleLanguageChange("cpp"));
    const cpp = result.current.currentCode;
    act(() => result.current.handleLanguageChange("csharp"));
    const csharp = result.current.currentCode;
    act(() => result.current.handleLanguageChange("c"));

    // Then
    expect(cpp).toBe("");
    expect(csharp).toBe(drafts.csharp);
    expect(result.current.currentCode).toBe("int updated;");
  });

  it("keeps JS and TS drafts when reloading on TS and returning to JS", async () => {
    // Given
    const challenge = createChallengeFixture({
      supportedLanguages: ["javascript", "typescript"],
      starterCodeByLanguage: { javascript: "JS starter", typescript: "TS starter" },
    });
    const contest = {
      tournamentId: "contest",
      canSubmit: true,
      onSubmissionError: vi.fn(),
      replay: { viewerId: "player", enabled: true },
    };
    vi.mocked(openReplaySession).mockResolvedValue({
      version: 2,
      started_at: "2026-01-01T10:00:00Z",
      elapsed_ms: 0,
      last_seq: 0,
      last_t_ms: 0,
      language: "javascript",
      source_code: "JS starter",
    });
    const first = renderHook(() => useChallengeWorkspaceState(challenge, contest));
    await waitFor(() => expect(first.result.current.isReplayInitializing).toBe(false));
    // When
    act(() => first.result.current.handleCodeChange("JS draft"));
    act(() => first.result.current.handleLanguageChange("typescript"));
    act(() => first.result.current.handleCodeChange("TS draft"));
    first.unmount();
    localStorage.clear();
    vi.mocked(openReplaySession).mockResolvedValue({
      version: 2,
      started_at: "2026-01-01T10:00:00Z",
      elapsed_ms: 5000,
      last_seq: 4,
      last_t_ms: 1000,
      language: "typescript",
      source_code: "TS draft",
      drafts: { javascript: "JS draft", typescript: "TS draft" },
    });
    const reloaded = renderHook(() => useChallengeWorkspaceState(challenge, contest));
    await waitFor(() => expect(reloaded.result.current.isReplayInitializing).toBe(false));
    // Then
    expect(reloaded.result.current.selectedLanguage).toBe("typescript");
    expect(reloaded.result.current.currentCode).toBe("TS draft");
    // When
    act(() => reloaded.result.current.handleLanguageChange("javascript"));
    // Then
    expect(reloaded.result.current.currentCode).toBe("JS draft");
    // When
    act(() => reloaded.result.current.handleLanguageChange("typescript"));
    // Then
    expect(reloaded.result.current.currentCode).toBe("TS draft");
  });
});
