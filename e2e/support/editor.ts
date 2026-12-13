import { expect, type Page } from "@playwright/test";

export const acceptedMirrorLog =
  'function Solve(log) { const value = String(log).toLowerCase().replace(/[^a-z0-9]/g, ""); return value === [...value].reverse().join(""); }';
export const wrongMirrorLog = "function Solve(log) { return false; }";

export async function writeSolution(page: Page, source: string, match = false) {
  await page
    .getByRole("button", { name: match ? "Match language" : "Language", exact: true })
    .click();
  await page.getByRole("option", { name: "JavaScript", exact: true }).click();
  const editor = page.getByRole("textbox", { name: "Editor content", exact: true });
  await expect(editor).toBeVisible({ timeout: 30_000 });
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText(source);
}
