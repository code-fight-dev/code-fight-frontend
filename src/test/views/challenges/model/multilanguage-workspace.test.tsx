import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { parseChallengeFromTaskPayload } from "@/entities/challenge";
import { useChallengeWorkspaceState } from "@/views/challenges/model/useChallengeWorkspaceState";

const javaStarter = `public class Main {
    static String solve(String input) {
        return "";
    }
}`;

const runtimes = [
  {
    language: "c",
    label: "C",
    version: "23",
    otherVersion: "17",
    starter: 'const char* solve(const char* input) { return ""; }',
    invalidSource: "int main(void) { invalid syntax }",
    diagnostic: "main.c:1:18: error: unknown type name 'invalid'",
  },
  {
    language: "java",
    label: "Java",
    version: "21",
    otherVersion: "25",
    starter: javaStarter,
    invalidSource: "public class Main { invalid syntax }",
    diagnostic: "Main.java:1: error: ';' expected",
  },
  {
    language: "csharp",
    label: "C#",
    version: "12.0",
    otherVersion: "13.0",
    starter: `using System;
class Program {
    static string Solve(string input) {
        return "";
    }
    static void Main() {
        Console.Write(Solve(Console.In.ReadToEnd()));
    }
}`,
    invalidSource: "class Program { invalid syntax }",
    diagnostic: "Program.cs(1,32): error CS1002: ; expected",
  },
] as const;

type Runtime = (typeof runtimes)[number];

function createCatalogChallenge(
  runtime: Runtime,
  languageVersion: string = runtime.version,
) {
  const challenge = parseChallengeFromTaskPayload({
    id: `challenge-${runtime.language}`,
    taskId: `task-${runtime.language}`,
    slug: "mirror-log",
    title: "Mirror Log",
    supportedLanguages: ["typescript", runtime.language],
    languageVersions: { typescript: "5.9.3", [runtime.language]: languageVersion },
    starterCodeByLanguage: {
      typescript: "function solve(input: string) { return input; }",
      [runtime.language]: runtime.starter,
    },
  });

  if (!challenge) throw new Error("Invalid catalog fixture");
  return challenge;
}

describe.each(runtimes)("$label challenge workspace flow", (runtime) => {
  const { language, starter } = runtime;
  afterEach(() => vi.unstubAllGlobals());

  it("loads the catalog starter and preserves each language's draft", () => {
    // Given
    const challenge = createCatalogChallenge(runtime);
    const { result } = renderHook(() => useChallengeWorkspaceState(challenge));
    const typescriptDraft = "function solve() { return 42; }";
    const draft = starter.replace('return "";', "return input;");

    // When
    act(() => result.current.handleCodeChange(typescriptDraft));
    act(() => result.current.handleLanguageChange(language));

    // Then
    expect(result.current.currentCode).toBe(starter);

    // When
    act(() => result.current.handleCodeChange(draft));
    act(() => result.current.handleLanguageChange("typescript"));

    // Then
    expect(result.current.currentCode).toBe(typescriptDraft);

    // When
    act(() => result.current.handleLanguageChange(language));

    // Then
    expect(result.current.currentCode).toBe(draft);
    expect(challenge.starterCodeByLanguage[language]).toBe(starter);
  });

  it.each([
    ["run", "accepted", runtime.version, "practice"],
    ["submit", "accepted", runtime.otherVersion, "practice"],
    ["run", "compile_error", runtime.otherVersion, "practice"],
    ["submit", "compile_error", runtime.version, "practice"],
    ["run", "accepted", runtime.otherVersion, "contest"],
    ["submit", "accepted", runtime.version, "contest"],
  ] as const)(
    "%s retains %s with catalog version %s in %s",
    async (action, verdict, languageVersion, mode) => {
      // Given
      const contest =
        mode === "contest"
          ? { tournamentId: "cup", canSubmit: true, onSubmissionError: vi.fn() }
          : undefined;
      const challenge = createCatalogChallenge(runtime, languageVersion);
      const sourceCode =
        verdict === "accepted"
          ? starter.replace('return "";', "return input;")
          : runtime.invalidSource;
      const fetchMock = vi.fn().mockImplementation(async () =>
        Response.json({
          id: `execution-${language}`,
          task_id: challenge.taskId,
          user_id: "player",
          tournament_id: contest?.tournamentId,
          language,
          language_version: languageVersion,
          source_code: sourceCode,
          status: "finished",
          judge_status: "finished",
          verdict,
          passed_tests: verdict === "accepted" ? 1 : 0,
          total_tests: 1,
          score: verdict === "accepted" ? 100 : 0,
          created_at: "2026-11-29T12:00:00Z",
          updated_at: "2026-11-29T12:00:01Z",
          test_results: [],
          stderr_truncated: verdict === "compile_error" ? runtime.diagnostic : "",
        }),
      );
      vi.stubGlobal("fetch", fetchMock);

      const { result } = renderHook(() => useChallengeWorkspaceState(challenge, contest));

      // When
      act(() => result.current.handleLanguageChange(language));
      act(() => {
        result.current.handleCodeChange(sourceCode);
        result.current.setCustomInput("echo this input");
      });
      act(() => result.current.handleAction(action));

      await waitFor(() => expect(result.current.isBusy).toBe(false));

      // Then
      const endpoint =
        contest && action === "submit"
          ? `/api/tournaments/${contest.tournamentId}/problems/${challenge.taskId}/submissions`
          : `/api/tasks/${challenge.taskId}/${action === "run" ? "runs" : "submissions"}`;
      const executionRequests = fetchMock.mock.calls.filter(
        ([url]) => typeof url === "string" && url.endsWith(endpoint),
      );
      expect(executionRequests).toHaveLength(1);
      const [, request] = executionRequests[0] as [string, RequestInit];
      expect(request).toMatchObject({ method: "POST", credentials: "include" });
      expect(JSON.parse(request.body as string)).toEqual({
        language,
        language_version: languageVersion,
        source_code: sourceCode,
        ...(action === "run" ? { custom_test: { input: "echo this input" } } : {}),
      });
      expect(result.current.workspaceTab).toBe("console");
      expect(result.current.outputMessage).toContain(
        verdict === "accepted" ? "Verdict: Accepted" : "Verdict: Compile Error",
      );
      if (verdict === "compile_error") {
        expect(result.current.outputMessage).toContain(runtime.diagnostic);
      }
      if (action === "submit") {
        expect(result.current.submissions[0]).toMatchObject({
          language,
          verdict,
        });
      }
    },
  );

  it.each(["run", "submit"] as const)(
    "does not %s without a catalog runtime version",
    (action) => {
      // Given
      const challenge = createCatalogChallenge(runtime, "");
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      const { result } = renderHook(() => useChallengeWorkspaceState(challenge));

      // When
      act(() => result.current.handleLanguageChange(language));
      act(() => result.current.handleAction(action));

      // Then
      expect(fetchMock).not.toHaveBeenCalled();
      expect(result.current.executionStatus).toBe("error");
      expect(result.current.outputMessage).toContain(
        "Language version is not configured for this challenge.",
      );
    },
  );
});
