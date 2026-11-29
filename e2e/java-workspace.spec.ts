import { test } from "@playwright/test";
import { verifyCatalogWorkspace } from "./helpers/catalog-workspace";

test("Java catalog starter, run and submit through the challenge workspace", async ({
  page,
  baseURL,
}) => {
  await verifyCatalogWorkspace(page, baseURL, {
    language: "java",
    label: "Java",
    version: "21",
    fileName: "Main.java",
    starterMarker: "public class Main",
    solutionLines: [
      'String value = input.replaceAll("[^A-Za-z0-9]", "").toLowerCase(java.util.Locale.ROOT);',
      "return Boolean.toString(value.contentEquals(new StringBuilder(value).reverse()));",
    ],
    invalidSource: "public class Main { invalid syntax }",
  });
});
