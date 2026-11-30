import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ContestRatingChange } from "@/entities/tournament/ui/ContestRatingChange";

describe("contest rating snapshots", () => {
  it.each([{ contestRatingBefore: null, contestRatingAfter: null }, {}])(
    "does not invent a rating for a participant without rating history: %j",
    (result) => {
      render(<ContestRatingChange {...result} />);
      expect(screen.getByText("No rating change available")).toBeInTheDocument();
      expect(screen.queryByText(/1,000|\(\+0\)/)).not.toBeInTheDocument();
    },
  );

  it.each([
    { before: 1000, after: 1016, text: "1,000 → 1,016", delta: "(+16)" },
    { before: 1000, after: 984, text: "1,000 → 984", delta: "(-16)" },
    { before: 1250, after: 1250, text: "1,250 → 1,250", delta: "(+0)" },
    { before: 0, after: 0, text: "0 → 0", delta: "(+0)" },
  ])(
    "shows the supplied before/after rating and signed change: $text",
    ({ before, after, text, delta }) => {
      render(
        <ContestRatingChange contestRatingBefore={before} contestRatingAfter={after} />,
      );
      expect(screen.getByText(text)).toBeInTheDocument();
      expect(screen.getByText(delta)).toBeInTheDocument();
      expect(screen.queryByText("No rating change available")).not.toBeInTheDocument();
    },
  );

  it("does not calculate a change from a missing snapshot", () => {
    render(<ContestRatingChange contestRatingAfter={1016} />);
    expect(screen.getByText("— → 1,016")).toBeInTheDocument();
    expect(screen.queryByText(/\([+-]\d+\)/)).not.toBeInTheDocument();
  });
});
