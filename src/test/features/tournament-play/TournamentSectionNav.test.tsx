import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TournamentSectionNav } from "@/features/tournament-play/ui/TournamentSectionNav";

const sections = [
  { id: "overview", label: "Overview" },
  { id: "standings", label: "Standings" },
  { id: "bracket", label: "Bracket" },
];
let tops: Record<string, number>;
beforeEach(() => {
  tops = { overview: 0, bracket: 600, standings: 1200 };
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(
    () => [new DOMRect()] as unknown as DOMRectList,
  );
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
    this: Element,
  ) {
    return new DOMRect(0, tops[this.id] ?? 0, 300, 100);
  });
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    queueMicrotask(() => callback(0));
    return 1;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});
function view() {
  return render(
    <>
      <TournamentSectionNav sections={sections} />
      <section id="overview" />
      <section id="bracket" />
      <section id="standings" />
    </>,
  );
}
describe("current tournament section", () => {
  it("recalculates the active section when resize changes the layout", async () => {
    // Given
    tops = { overview: -600, bracket: 100, standings: 700 };

    // When
    view();

    // Then
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Bracket" })).toHaveAttribute(
        "aria-current",
        "location",
      ),
    );

    // When
    tops = { overview: 0, bracket: 600, standings: 1200 };
    fireEvent.resize(window);

    // Then
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute(
        "aria-current",
        "location",
      ),
    );
  });
  it("tracks the physical section order on scroll, independent of navigation order", async () => {
    // Given
    view();

    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute(
        "aria-current",
        "location",
      ),
    );

    // When
    tops = { overview: -600, bracket: 0, standings: 600 };
    fireEvent.scroll(window);

    // Then
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Bracket" })).toHaveAttribute(
        "aria-current",
        "location",
      ),
    );

    // When
    tops = { overview: -1000, bracket: -400, standings: 200 };
    fireEvent.scroll(window);

    // Then
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Standings" })).toHaveAttribute(
        "aria-current",
        "location",
      ),
    );
    expect(screen.getByRole("link", { name: "Bracket" })).not.toHaveAttribute(
      "aria-current",
    );

    // When
    tops = { overview: 0, bracket: 600, standings: 1200 };
    fireEvent.scroll(window);

    // Then
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute(
        "aria-current",
        "location",
      ),
    );
  });
  it("keeps anchor navigation and marks the selected destination", async () => {
    // When
    view();
    tops = { overview: -1000, bracket: -400, standings: 192 };
    fireEvent.click(screen.getByRole("link", { name: "Standings" }));
    fireEvent.scroll(window);

    // Then
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Standings" })).toHaveAttribute(
        "aria-current",
        "location",
      ),
    );
    expect(screen.getByRole("link", { name: "Standings" })).toHaveAttribute(
      "href",
      "#standings",
    );
  });
  it("honors a deep link once and keeps it through polling renders", async () => {
    // Given
    window.history.replaceState(null, "", "/#standings");
    tops.standings = 192;

    // When
    const { rerender } = view();

    // Then
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalledOnce());

    // When
    rerender(
      <>
        <TournamentSectionNav sections={sections.map((section) => ({ ...section }))} />
        <section id="overview" />
        <section id="bracket" />
        <section id="standings" />
      </>,
    );

    // Then
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledOnce();
  });
});
