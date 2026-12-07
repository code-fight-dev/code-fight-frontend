import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { publishSharedProblemSet, changeTournamentStatus } from "@/entities/tournament";
import { PublishTournament } from "@/features/tournament-management/ui/PublishTournament";
import { createTournamentDraftFixture } from "@/test/fixtures/tournament";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/entities/tournament", () => ({
  publishSharedProblemSet: vi.fn(),
  changeTournamentStatus: vi.fn(),
}));
beforeEach(() => vi.resetAllMocks());
function renderPublisher(taskCount = 2) {
  render(
    <PublishTournament
      draft={createTournamentDraftFixture({ configVersion: 7 })}
      tasks={Array.from({ length: taskCount }, (_, i) => ({
        slug: `task-${i}`,
        title: `Task ${i}`,
      }))}
    />,
  );
  fireEvent.change(screen.getByLabelText("Tournament format"), {
    target: { value: "shared_problem_set" },
  });
}
function addTask(index: number) {
  fireEvent.change(screen.getByLabelText("Add a challenge"), {
    target: { value: `task-${index}` },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add problem" }));
}
function setSchedule() {
  for (const [label, date] of [
    ["Registration closes", "2026-12-01T17:00"],
    ["Scheduled start", "2026-12-01T18:00"],
    ["Scheduled end", "2026-12-01T19:00"],
  ])
    fireEvent.change(screen.getByLabelText(label), { target: { value: date } });
}
describe("shared contest publishing", () => {
  it("requires problems and a schedule, and submits their selected order", async () => {
    renderPublisher();
    expect(
      screen.getByRole("button", { name: "Publish and open registration" }),
    ).toBeDisabled();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    addTask(0);
    addTask(1);
    fireEvent.click(screen.getByRole("button", { name: "Move Task 1 up" }));
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("1. Task 1");
    setSchedule();
    fireEvent.click(
      screen.getByRole("button", { name: "Publish and open registration" }),
    );
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(publishSharedProblemSet).toHaveBeenCalledWith(
      "draft-id",
      7,
      ["task-1", "task-0"],
      {
        registrationClosesAt: new Date("2026-12-01T17:00").toISOString(),
        startsAt: new Date("2026-12-01T18:00").toISOString(),
        endsAt: new Date("2026-12-01T19:00").toISOString(),
      },
    );
    expect(changeTournamentStatus).not.toHaveBeenCalled();
  });
  it("rejects an incomplete schedule and retains selected tasks after a server refusal", async () => {
    renderPublisher();
    addTask(0);
    fireEvent.click(
      screen.getByRole("button", { name: "Publish and open registration" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "all three schedule dates",
    );
    expect(publishSharedProblemSet).not.toHaveBeenCalled();
    setSchedule();
    vi.mocked(publishSharedProblemSet).mockRejectedValue(
      new Error("Stale configuration"),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Publish and open registration" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Stale configuration");
    expect(screen.getByRole("listitem")).toHaveTextContent("Task 0");
    expect(router.push).not.toHaveBeenCalled();
  });
  it("prevents duplicates, permits removal, and limits the ordered set to 20 tasks", () => {
    renderPublisher(21);
    for (let i = 0; i < 20; i++) addTask(i);
    expect(
      within(screen.getByLabelText("Add a challenge")).queryByRole("option", {
        name: "Task 0",
      }),
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Add a challenge"), {
      target: { value: "task-20" },
    });
    expect(screen.getByRole("button", { name: "Add problem" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Remove Task 0" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(19);
    expect(screen.getByRole("button", { name: "Add problem" })).toBeEnabled();
  });
  it("keeps round-robin selection and optional scheduling separate", () => {
    renderPublisher();
    addTask(0);
    fireEvent.change(screen.getByLabelText("Tournament format"), {
      target: { value: "round_robin" },
    });
    expect(screen.getByLabelText("Tournament challenge")).toBeInTheDocument();
    expect(screen.getByRole("checkbox")).toBeInTheDocument();
    expect(screen.queryByText("Contest problems (1–20)")).not.toBeInTheDocument();
  });
});
