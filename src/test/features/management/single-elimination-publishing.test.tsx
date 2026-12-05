import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { publishSingleElimination } from "@/entities/tournament";
import { PublishTournament } from "@/features/tournament-management/ui/PublishTournament";
import { createTournamentDraftFixture } from "@/test/fixtures/tournament";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/entities/tournament", () => ({ publishSingleElimination: vi.fn() }));
beforeEach(() => vi.resetAllMocks());
function publisher() {
  render(
    <PublishTournament
      draft={createTournamentDraftFixture({ configVersion: 7 })}
      tasks={[{ slug: "mirror-log", title: "Mirror Log" }]}
    />,
  );
  fireEvent.change(screen.getByLabelText("Tournament format"), {
    target: { value: "single_elimination" },
  });
}
function schedule() {
  for (const [label, value] of [
    ["Registration closes", "2026-12-03T17:00"],
    ["Scheduled start", "2026-12-03T17:00"],
    ["Scheduled end", "2026-12-03T19:00"],
  ])
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
describe("single-elimination publishing", () => {
  it("requires one task and a schedule without offering manual timing", async () => {
    // Given
    publisher();

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Add a challenge")).not.toBeInTheDocument();
    const publish = screen.getByRole("button", { name: "Publish and open registration" });
    expect(publish).toBeDisabled();

    // When
    fireEvent.change(screen.getByLabelText("Tournament challenge"), {
      target: { value: "mirror-log" },
    });
    fireEvent.click(publish);

    // Then
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "all three schedule dates",
    );
    expect(publishSingleElimination).not.toHaveBeenCalled();

    // When
    schedule();
    fireEvent.click(publish);

    // Then
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith("/tournaments/draft-id"),
    );
    expect(publishSingleElimination).toHaveBeenCalledWith("draft-id", 7, "mirror-log", {
      registrationClosesAt: new Date("2026-12-03T17:00").toISOString(),
      startsAt: new Date("2026-12-03T17:00").toISOString(),
      endsAt: new Date("2026-12-03T19:00").toISOString(),
    });
  });
  it("rejects an invalid order and preserves the form for a retry after an API error", async () => {
    // Given
    publisher();
    schedule();
    fireEvent.change(screen.getByLabelText("Tournament challenge"), {
      target: { value: "mirror-log" },
    });
    fireEvent.change(screen.getByLabelText("Scheduled end"), {
      target: { value: "2026-12-03T16:00" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Publish and open registration" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("end must follow");
    expect(publishSingleElimination).not.toHaveBeenCalled();

    // When
    schedule();
    vi.mocked(publishSingleElimination).mockRejectedValueOnce(
      new Error("Stale configuration"),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Publish and open registration" }),
    );

    // Then
    expect(await screen.findByRole("alert")).toHaveTextContent("Stale configuration");
    expect(screen.getByLabelText("Tournament challenge")).toHaveValue("mirror-log");
    expect(router.push).not.toHaveBeenCalled();

    // When
    fireEvent.click(
      screen.getByRole("button", { name: "Publish and open registration" }),
    );

    // Then
    await waitFor(() => expect(router.push).toHaveBeenCalled());
  });
});
