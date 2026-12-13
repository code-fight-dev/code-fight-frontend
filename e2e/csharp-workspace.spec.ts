import { test } from "@playwright/test";
import { verifyCatalogWorkspace } from "./helpers/catalog-workspace";

test("C# catalog starter, run and submit through the challenge workspace", async ({
  page,
  baseURL,
}) => {
  await verifyCatalogWorkspace(page, baseURL, {
    language: "csharp",
    label: "C#",
    version: "12.0",
    fileName: "Program.cs",
    starterMarker: "class Program",
    solutionLines: [
      'string value = System.Text.RegularExpressions.Regex.Replace(input, "[^A-Za-z0-9]", "").ToLowerInvariant();',
      "char[] reversed = value.ToCharArray();",
      "Array.Reverse(reversed);",
      'return value == new string(reversed) ? "true" : "false";',
    ],
    invalidSource: "class Program { invalid syntax }",
  });
});
