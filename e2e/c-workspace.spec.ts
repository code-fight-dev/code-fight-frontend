import { expect, test } from "@playwright/test";
import {
  pasteCode,
  selectLanguage,
  verifyCatalogWorkspace,
} from "./helpers/catalog-workspace";

test("C catalog starter, drafts, run and submit through the challenge workspace", async ({
  page,
  baseURL,
}) => {
  // Given
  await verifyCatalogWorkspace(page, baseURL, {
    language: "c",
    label: "C",
    version: "23",
    fileName: "main.c",
    starterMarker: "char* solve(const char* input)",
    starterStub: [
      "char* solve(const char* input) {",
      "    (void)input;",
      "    char* out = malloc(1);",
      "    out[0] = '\\0';",
      "    return out;",
      "}",
    ],
    solutionLines: [
      "#include <ctype.h>",
      "#include <string.h>",
      "char* solve(const char* input) {",
      "    size_t left = 0, right = strlen(input);",
      "    while (left < right) {",
      "        unsigned char a = input[left], b = input[right - 1];",
      "        if (!isalnum(a)) { left++; continue; }",
      "        if (!isalnum(b)) { right--; continue; }",
      '        if (tolower(a) != tolower(b)) return strdup("false");',
      "        left++;",
      "        right--;",
      "    }",
      '    return strdup("true");',
      "}",
    ],
    invalidSource: "int main(void) { invalid syntax }",
  });
  const drafts = [
    { label: "C", source: "int cDraft = 23;" },
    { label: "C++", source: "int cppDraft = 42;" },
    { label: "C#", source: "class CSharpDraft {}" },
  ];
  const lines = page.locator(".monaco-editor .view-lines");

  // When
  for (const draft of drafts) {
    await selectLanguage(page, draft.label);
    await pasteCode(page, draft.source);
    await expect(lines).toHaveText(draft.source);
  }

  // Then
  for (const draft of drafts) {
    await selectLanguage(page, draft.label);
    await expect(lines).toHaveText(draft.source);
  }
});
