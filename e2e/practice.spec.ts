import { openAsPlayer } from "./fixtures/compose-navigation";
import { expect, integrationSuite, test } from "./support/fixtures";
import { acceptedMirrorLog, wrongMirrorLog, writeSolution } from "./support/editor";

integrationSuite();
for (const [verdict, source] of [
  ["Accepted", acceptedMirrorLog],
  ["Wrong Answer", wrongMirrorLog],
] as const) {
  test(`practice submission receives ${verdict} from Judge`, async ({ players }) => {
    // Given
    const player = await players.create("practice");
    await openAsPlayer(player.page, "/challenges/mirror-log", player.username);
    await expect(
      player.page.getByRole("heading", { name: "Mirror Log", exact: true }),
    ).toBeVisible();

    // When
    await writeSolution(player.page, source);
    await player.page.getByRole("button", { name: "Submit", exact: true }).click();
    await player.page.getByRole("button", { name: "Submissions", exact: true }).click();

    // Then
    const submission = player.page.getByRole("article").filter({ hasText: "JAVASCRIPT" });
    await expect(submission).toHaveCount(1);
    await expect(submission).toContainText(`Verdict: ${verdict}`, { timeout: 60_000 });
    await expect(submission).toContainText("Status: Finished");
  });
}
