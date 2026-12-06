import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ReplayEventsPanel } from "@/views/arena-replay-room/ui/ReplayEventsPanel";

describe("ReplayEventsPanel", () => {
  it("collapses accessibly and seeks to receipt time when reopened", () => {
    // Given
    const onSeek = vi.fn();
    render(
      <ReplayEventsPanel
        events={[
          { id: "verdict", tMs: 135000, label: "Accepted", executionId: "execution-a" },
        ]}
        onSeek={onSeek}
      />,
    );
    const toggle = screen.getByRole("button", { name: "Events" });
    // When
    fireEvent.click(toggle);
    // Then
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: /Accepted/ })).not.toBeInTheDocument();
    // When
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: /Accepted/ }));
    // Then
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(onSeek).toHaveBeenCalledWith(135000);
    expect(screen.getByText("02:15")).toBeVisible();
  });
});
