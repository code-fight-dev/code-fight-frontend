import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { changeTournamentStatus } from "@/entities/tournament";
import { PublishTournament } from "@/features/tournament-management/ui/PublishTournament";
import { buildTournamentSchedule } from "@/features/tournament-management/model/schedule";
import { createTournamentDraftFixture } from "@/test/fixtures/tournament";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/entities/tournament", () => ({ changeTournamentStatus: vi.fn() }));
beforeEach(() => vi.resetAllMocks());

function renderPublisher() {
  render(
    <PublishTournament
      draft={createTournamentDraftFixture({ configVersion: 7 })}
      tasks={[{ slug: "mirror-log", title: "Mirror Log" }]}
    />,
  );
  fireEvent.change(screen.getByLabelText("Tournament challenge"), {
    target: { value: "mirror-log" },
  });
}

describe("scheduled tournament publishing", () => {
  it("preserves publishing without a schedule", async () => {
    renderPublisher();
    fireEvent.click(
      screen.getByRole("button", { name: "Publish and open registration" }),
    );
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith("/tournaments/draft-id"),
    );
    expect(changeTournamentStatus).toHaveBeenCalledWith(
      "draft-id",
      "published",
      7,
      "mirror-log",
      undefined,
    );
  });

  it("sends three UTC timestamps together and allows registration to close at the start", async () => {
    renderPublisher();
    fireEvent.click(screen.getByRole("checkbox"));
    const values = {
      registrationClosesAt: "2026-12-01T18:00:00",
      startsAt: "2026-12-01T18:00:00",
      endsAt: "2026-12-01T19:00:00",
    };
    for (const [label, field] of [
      ["Registration closes", "registrationClosesAt"],
      ["Scheduled start", "startsAt"],
      ["Scheduled end", "endsAt"],
    ] as const) {
      fireEvent.change(screen.getByLabelText(label), {
        target: { value: values[field] },
      });
    }
    fireEvent.click(
      screen.getByRole("button", { name: "Publish and open registration" }),
    );
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(changeTournamentStatus).toHaveBeenCalledWith(
      "draft-id",
      "published",
      7,
      "mirror-log",
      {
        registrationClosesAt: new Date(values.registrationClosesAt).toISOString(),
        startsAt: new Date(values.startsAt).toISOString(),
        endsAt: new Date(values.endsAt).toISOString(),
      },
    );
  });

  it("does not send an incomplete schedule", async () => {
    renderPublisher();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(
      screen.getByRole("button", { name: "Publish and open registration" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "all three schedule dates",
    );
    expect(changeTournamentStatus).not.toHaveBeenCalled();
  });

  it.each([
    {
      registrationClosesAt: "2026-12-01T19:00",
      startsAt: "2026-12-01T18:00",
      endsAt: "2026-12-01T20:00",
    },
    {
      registrationClosesAt: "2026-12-01T17:00",
      startsAt: "2026-12-01T18:00",
      endsAt: "2026-12-01T18:00",
    },
    {
      registrationClosesAt: "2026-02-30T17:00",
      startsAt: "2026-12-01T18:00",
      endsAt: "2026-12-01T19:00",
    },
  ])("rejects invalid schedule dates or ordering: %j", (values) => {
    expect(() => buildTournamentSchedule(values)).toThrow();
  });
});
