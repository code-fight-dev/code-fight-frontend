import { describe, expect, it } from "vitest";
import {
  PROGRAMMING_LANGUAGE_BY_ID,
  parseChallengeFromTaskPayload,
  parseVerdict,
} from "@/entities/challenge";
import { parseMatchSubmissionFromSnakeCase } from "@/entities/match";

describe("multilanguage execution contract", () => {
  it("retains the enabled runtime versions and starter functions from the backend", () => {
    // Given
    const languageVersions = {
      c: "23",
      cpp: "20",
      csharp: "12.0",
      java: "21",
      javascript: "node24",
      typescript: "5.9.3",
    };
    const starterCodeByLanguage = {
      c: "int main(void) { return 0; }",
      cpp: "int Solve(std::vector<int> values) { return 0; }",
      csharp: "using System; class Program { static void Main() { Console.Write(42); } }",
      java: "public class Main { public static void main(String[] args) {} }",
      javascript: "function Solve(values) { return 0; }",
      typescript: "function Solve(values: number[]): number { return 0; }",
    };

    // When
    const challenge = parseChallengeFromTaskPayload({
      id: "task-1",
      slug: "sum",
      title: "Sum",
      supportedLanguages: Object.keys(languageVersions),
      languageVersions,
      starterCodeByLanguage,
    });

    // Then
    expect(challenge?.supportedLanguages).toEqual(Object.keys(languageVersions));
    expect(challenge?.languageVersions).toEqual(languageVersions);
    expect(challenge?.starterCodeByLanguage).toEqual(starterCodeByLanguage);
  });

  it.each([
    {
      id: "c",
      label: "C",
      monacoLanguage: "c",
      extension: "c",
      fileName: "main.c",
    },
    {
      id: "java",
      label: "Java",
      monacoLanguage: "java",
      extension: "java",
      fileName: "Main.java",
    },
    {
      id: "csharp",
      label: "C#",
      monacoLanguage: "csharp",
      extension: "cs",
      fileName: "Program.cs",
    },
  ] as const)(
    "maps $label to its Monaco mode and runtime entry-point file",
    (metadata) => {
      // Given
      const { id } = metadata;

      // When
      const language = PROGRAMMING_LANGUAGE_BY_ID[id];

      // Then
      expect(language).toMatchObject(metadata);
    },
  );

  it.each(["java", "csharp", "c"] as const)(
    "does not enable %s or its starter when the catalog omits it",
    (language) => {
      // Given
      const payload = {
        id: "task-1",
        slug: "sum",
        title: "Sum",
        supportedLanguages: ["typescript"],
        languageVersions: { typescript: "5.9.3" },
        starterCodeByLanguage: {
          typescript: "function Solve(values: number[]): number { return 0; }",
          [language]: "catalog starter for an unavailable language",
        },
      };

      // When
      const challenge = parseChallengeFromTaskPayload(payload);

      // Then
      expect(challenge?.supportedLanguages).toEqual(["typescript"]);
      expect(challenge?.languageVersions[language]).toBeUndefined();
      expect(challenge?.starterCodeByLanguage[language]).toBeUndefined();
    },
  );

  it.each(["output_limit_exceeded", "output_directory_limit_exceeded"])(
    "preserves supervisor verdict %s",
    (verdict) => expect(parseVerdict(verdict)).toBe(verdict),
  );

  it.each(["output_limit_exceeded", "output_directory_limit_exceeded"])(
    "retains arena results with verdict %s",
    (verdict) => {
      const result = parseMatchSubmissionFromSnakeCase({
        id: "submission-1",
        task_id: "task-1",
        user_id: "user-1",
        language: "javascript",
        language_version: "node24",
        status: "finished",
        verdict,
        passed_tests: 0,
        total_tests: 1,
        score: 0,
        created_at: "2026-10-14T12:00:00Z",
        updated_at: "2026-10-14T12:00:01Z",
      });
      expect(result?.verdict).toBe(verdict);
    },
  );
});
