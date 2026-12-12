import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { parseChallengeFromTaskPayload } from "@/entities/challenge";
import { useChallengeWorkspaceState } from "@/views/challenges/model/useChallengeWorkspaceState";

const javaStarter = `public class Main {
    static String solve(String input) {
        return "";
    }
}`;

function createCatalogChallenge(languageVersion = "21") {
  const challenge = parseChallengeFromTaskPayload({
    id: "task-java",
    slug: "mirror-log",
    title: "Mirror Log",
    supportedLanguages: ["typescript", "java"],
    languageVersions: { typescript: "5.9.3", java: languageVersion },
    starterCodeByLanguage: {
      typescript: "function solve(input: string) { return input; }",
      java: javaStarter,
    },
  });

  if (!challenge) throw new Error("Invalid catalog fixture");
  return challenge;
}

describe("Java challenge workspace flow", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("loads the catalog starter and preserves each language's draft", () => {
    const challenge = createCatalogChallenge();
    const { result } = renderHook(() => useChallengeWorkspaceState(challenge));
    const typescriptDraft = "function solve() { return 42; }";
    const javaDraft = javaStarter.replace('return "";', "return input;");

    act(() => result.current.handleCodeChange(typescriptDraft));
    act(() => result.current.handleLanguageChange("java"));
    expect(result.current.currentCode).toBe(javaStarter);

    act(() => result.current.handleCodeChange(javaDraft));
    act(() => result.current.handleLanguageChange("typescript"));
    expect(result.current.currentCode).toBe(typescriptDraft);
    act(() => result.current.handleLanguageChange("java"));
    expect(result.current.currentCode).toBe(javaDraft);
    expect(challenge.starterCodeByLanguage.java).toBe(javaStarter);
  });

  it.each([
    ["run", "accepted", "21"],
    ["submit", "accepted", "25"],
    ["run", "compile_error", "25"],
    ["submit", "compile_error", "21"],
  ] as const)(
    "sends the catalog Java identifier and version through %s and retains %s",
    async (action, verdict, languageVersion) => {
      const challenge = createCatalogChallenge(languageVersion);
      const sourceCode =
        verdict === "accepted"
          ? javaStarter.replace('return "";', "return input;")
          : "public class Main { invalid syntax }";
      const fetchMock = vi.fn().mockResolvedValue(
        Response.json({
          id: "execution-java",
          task_id: challenge.taskId,
          user_id: "user-java",
          language: "java",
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
          stderr_truncated:
            verdict === "compile_error" ? "Main.java:1: error: ';' expected" : "",
        }),
      );
      vi.stubGlobal("fetch", fetchMock);

      const { result } = renderHook(() => useChallengeWorkspaceState(challenge));
      act(() => result.current.handleLanguageChange("java"));
      act(() => {
        result.current.handleCodeChange(sourceCode);
        result.current.setCustomInput("echo this input");
      });
      act(() => result.current.handleAction(action));

      await waitFor(() => expect(result.current.isBusy).toBe(false));

      const [url, request] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toMatch(
        new RegExp(`/api/tasks/task-java/${action === "run" ? "runs" : "submissions"}$`),
      );
      expect(request).toMatchObject({ method: "POST", credentials: "include" });
      expect(JSON.parse(request.body as string)).toEqual({
        language: "java",
        language_version: languageVersion,
        source_code: sourceCode,
        ...(action === "run" ? { custom_test: { input: "echo this input" } } : {}),
      });
      expect(result.current.workspaceTab).toBe("console");
      expect(result.current.outputMessage).toContain(
        verdict === "accepted" ? "Verdict: Accepted" : "Verdict: Compile Error",
      );
      if (verdict === "compile_error") {
        expect(result.current.outputMessage).toContain("Main.java:1: error");
      }
      if (action === "submit") {
        expect(result.current.submissions[0]).toMatchObject({
          language: "java",
          verdict,
        });
      }
    },
  );

  it.each(["run", "submit"] as const)(
    "does not %s Java without a catalog runtime version",
    (action) => {
      const challenge = createCatalogChallenge("");
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      const { result } = renderHook(() => useChallengeWorkspaceState(challenge));

      act(() => result.current.handleLanguageChange("java"));
      act(() => result.current.handleAction(action));

      expect(fetchMock).not.toHaveBeenCalled();
      expect(result.current.executionStatus).toBe("error");
      expect(result.current.outputMessage).toContain(
        "Language version is not configured for this challenge.",
      );
    },
  );
});
