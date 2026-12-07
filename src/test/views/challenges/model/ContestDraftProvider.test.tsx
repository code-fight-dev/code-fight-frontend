import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ContestDraftProvider } from "@/views/challenges/model/ContestDraftProvider";
import { useChallengeWorkspaceState } from "@/views/challenges/model/useChallengeWorkspaceState";
import { createChallengeFixture } from "@/test/fixtures/challenge";

const session = vi.hoisted(() => ({ id: "first" }));
vi.mock("@/entities/viewer", () => ({
  useViewerSession: () => ({ viewer: { id: session.id } }),
}));
vi.mock("@/features/challenge-execution", () => ({
  useChallengeExecution: () => ({
    executionStatus: "idle",
    outputMessage: "",
    isBusy: false,
    submissions: [],
    handleAction: vi.fn(),
  }),
}));
function Editor({ taskId }: { taskId: string }) {
  const model = useChallengeWorkspaceState(createChallengeFixture({ taskId }), {
    tournamentId: "contest",
    canSubmit: true,
    onSubmissionError: () => {},
  });
  return (
    <>
      <input
        aria-label="Draft code"
        value={model.currentCode}
        onChange={(event) => model.handleCodeChange(event.target.value)}
      />
      <span>{model.selectedLanguage}</span>
      <button onClick={() => model.handleLanguageChange("python")}>Use Python</button>
    </>
  );
}
function Workspace({ taskId }: { taskId: string }) {
  return (
    <ContestDraftProvider>
      <Editor key={taskId} taskId={taskId} />
    </ContestDraftProvider>
  );
}
describe("contest drafts across problem navigation", () => {
  it("keeps code and selected language independently for each task", () => {
    session.id = "first";
    const { rerender } = render(<Workspace taskId="a" />);
    fireEvent.click(screen.getByRole("button", { name: "Use Python" }));
    fireEvent.change(screen.getByLabelText("Draft code"), {
      target: { value: "draft A" },
    });
    rerender(<Workspace taskId="b" />);
    expect(screen.getByLabelText("Draft code")).not.toHaveValue("draft A");
    fireEvent.change(screen.getByLabelText("Draft code"), {
      target: { value: "draft B" },
    });
    rerender(<Workspace taskId="a" />);
    expect(screen.getByLabelText("Draft code")).toHaveValue("draft A");
    expect(screen.getByText("python")).toBeInTheDocument();
    rerender(<Workspace taskId="b" />);
    expect(screen.getByLabelText("Draft code")).toHaveValue("draft B");
  });
  it("discards all drafts when the authenticated account changes", () => {
    session.id = "first";
    const { rerender } = render(<Workspace taskId="a" />);
    fireEvent.change(screen.getByLabelText("Draft code"), {
      target: { value: "private draft" },
    });
    session.id = "second";
    rerender(<Workspace taskId="a" />);
    expect(screen.getByLabelText("Draft code")).not.toHaveValue("private draft");
    session.id = "first";
    rerender(<Workspace taskId="a" />);
    expect(screen.getByLabelText("Draft code")).not.toHaveValue("private draft");
  });
});
