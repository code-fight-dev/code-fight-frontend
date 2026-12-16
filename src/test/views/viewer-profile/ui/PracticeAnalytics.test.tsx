import { StrictMode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getPracticeSubmissions,
  getPracticeSummary,
  useViewerSession,
} from "@/entities/viewer";
import type { PracticeSubmissionPage, PracticeSummary } from "@/entities/viewer";
import { ManagementError } from "@/shared/api/management";
import { PracticeAnalytics } from "@/views/viewer-profile/ui/PracticeAnalytics";
import { createViewerFixture } from "@/test/fixtures/viewer";
import {
  createPracticeSubmissionFixture,
  createPracticeSummaryFixture,
  createRepeatedPracticeFixture,
} from "@/test/fixtures/practice";

vi.mock("@/entities/viewer", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@/entities/viewer")),
  useViewerSession: vi.fn(),
  getPracticeSummary: vi.fn(),
  getPracticeSubmissions: vi.fn(),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function total(label: string) {
  return screen.getByText(label).closest("dt")?.nextElementSibling;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(useViewerSession).mockReturnValue({
    viewer: createViewerFixture("owner"),
    isLoading: false,
    isSigningOut: false,
    setViewer: vi.fn(),
    revalidate: vi.fn(),
    signOut: vi.fn(),
  });
  vi.mocked(getPracticeSummary).mockResolvedValue(createPracticeSummaryFixture());
  vi.mocked(getPracticeSubmissions).mockResolvedValue({ items: [] });
});

describe("profile practice analytics", () => {
  it.each([
    null,
    createViewerFixture("other"),
    createViewerFixture("admin", { role: "admin" }),
  ])("never requests another player's private analytics for viewer %j", (viewer) => {
    vi.mocked(useViewerSession).mockReturnValue({ ...useViewerSession(), viewer });
    render(<PracticeAnalytics profileId="owner" />);
    expect(screen.queryByText("Practice analytics")).not.toBeInTheDocument();
    expect(getPracticeSummary).not.toHaveBeenCalled();
    expect(getPracticeSubmissions).not.toHaveBeenCalled();
  });

  it("shows independent loading states and then an empty summary and history", async () => {
    const summary = deferred<PracticeSummary>();
    const history = deferred<PracticeSubmissionPage>();
    vi.mocked(getPracticeSummary).mockReturnValue(summary.promise);
    vi.mocked(getPracticeSubmissions).mockReturnValue(history.promise);
    render(<PracticeAnalytics profileId="owner" />);
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    expect(screen.getByText("Loading practice summary…")).toBeInTheDocument();
    expect(screen.getByText("Loading practice submissions…")).toBeInTheDocument();
    expect(screen.queryByText("Solved tasks")).not.toBeInTheDocument();
    await act(async () => summary.resolve(createPracticeSummaryFixture()));
    expect(total("Solved tasks")).toHaveTextContent("0");
    expect(screen.getByText(/No practice attempts yet/)).toBeInTheDocument();
    expect(screen.queryByText(/% solved/)).not.toBeInTheDocument();
    expect(screen.getByText("Loading practice submissions…")).toBeInTheDocument();
    await act(async () => history.resolve({ items: [] }));
    expect(screen.getByText("No practice submissions yet.")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Load more submissions" }),
    ).not.toBeInTheDocument();
  });

  it("keeps details collapsed, switches panels and closes without refetching", async () => {
    const { summary, items } = createRepeatedPracticeFixture();
    vi.mocked(getPracticeSummary).mockResolvedValue(summary);
    vi.mocked(getPracticeSubmissions).mockResolvedValue({ items });
    render(<PracticeAnalytics profileId="owner" />);
    await screen.findByText("Solved tasks");
    const breakdown = screen.getByRole("button", { name: "Breakdown" });
    const history = screen.getByRole("button", { name: "History" });
    expect(breakdown).toHaveAttribute("aria-expanded", "false");
    expect(history).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("By difficulty")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    fireEvent.click(breakdown);
    expect(screen.getByText("By difficulty")).toBeVisible();
    fireEvent.click(history);
    expect(breakdown).toHaveAttribute("aria-expanded", "false");
    expect(history).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByText("By difficulty")).not.toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(items.length);
    fireEvent.click(history);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(total("Practice submissions")).toHaveTextContent("3");
    expect(getPracticeSummary).toHaveBeenCalledTimes(1);
    expect(getPracticeSubmissions).toHaveBeenCalledTimes(1);
  });

  it("shows server totals rather than counting loaded rows or adding language breakdowns", async () => {
    const { summary, items } = createRepeatedPracticeFixture();
    vi.mocked(getPracticeSummary).mockResolvedValue(summary);
    vi.mocked(getPracticeSubmissions).mockResolvedValue({
      items: items.slice(0, 1),
      nextCursor: "second",
    });
    render(<PracticeAnalytics profileId="owner" />);
    await screen.findByText("Solved tasks");
    expect(total("Solved tasks")).toHaveTextContent("1");
    expect(total("Attempted tasks")).toHaveTextContent("1");
    expect(total("Practice submissions")).toHaveTextContent("3");
    fireEvent.click(screen.getByRole("button", { name: "Breakdown" }));
    expect(screen.getAllByText("1 solved · 1 attempted")).toHaveLength(4);
    expect(screen.getByRole("img", { name: "JavaScript" })).toBeVisible();
    expect(screen.getByRole("img", { name: "Python" })).toBeVisible();
    expect(screen.getByText("1 accepted / 2 submissions")).toBeInTheDocument();
    expect(screen.getByText("1 accepted / 1 submission")).toBeInTheDocument();
  });

  it("handles unattempted tasks and missing language statistics", async () => {
    render(<PracticeAnalytics profileId="owner" />);
    await screen.findByText("Solved tasks");
    fireEvent.click(screen.getByRole("button", { name: "Breakdown" }));
    expect(screen.getByText("0 in progress")).toBeVisible();
    expect(screen.getByText("8 available")).toBeVisible();
    expect(screen.getByText("No language data yet.")).toBeVisible();
    expect(screen.getAllByText("0 solved · 0 attempted")).toHaveLength(2);
  });

  it("keeps unfamiliar language names readable alongside language icons", async () => {
    const { summary } = createRepeatedPracticeFixture();
    summary.byLanguage[0].language = "C++";
    summary.byLanguage[1].language = "Elixir";
    vi.mocked(getPracticeSummary).mockResolvedValue(summary);
    render(<PracticeAnalytics profileId="owner" />);
    await screen.findByText("Solved tasks");
    fireEvent.click(screen.getByRole("button", { name: "Breakdown" }));
    expect(screen.getByRole("img", { name: "C++" })).toHaveAttribute("title", "C++");
    expect(screen.getByText("Elixir")).toBeVisible();
  });

  it("renders distinct difficulties and categories exactly as supplied", async () => {
    vi.mocked(getPracticeSummary).mockResolvedValue(
      createPracticeSummaryFixture({
        totals: { submissions: 30, attemptedTasks: 9, solvedTasks: 4 },
        byDifficulty: [
          { key: "easy", attemptedTasks: 0, solvedTasks: 0, availableTasks: 8 },
          { key: "medium", attemptedTasks: 2, solvedTasks: 2, availableTasks: 5 },
          { key: "hard", attemptedTasks: 7, solvedTasks: 2, availableTasks: 5 },
        ],
        byCategory: [
          {
            key: "Dynamic Programming",
            attemptedTasks: 8,
            solvedTasks: 3,
            availableTasks: 6,
          },
        ],
      }),
    );
    render(<PracticeAnalytics profileId="owner" />);
    await screen.findByText("Solved tasks");
    fireEvent.click(screen.getByRole("button", { name: "Breakdown" }));
    expect(await screen.findByText("2 solved · 7 attempted")).toBeInTheDocument();
    expect(screen.getByText("2 solved · 2 attempted")).toBeInTheDocument();
    expect(screen.getByText("3 solved · 8 attempted")).toBeInTheDocument();
    expect(screen.getByText("Dynamic Programming")).toBeInTheDocument();
    expect(total("Attempted tasks")).toHaveTextContent("9");
    expect(screen.getByText("5 in progress")).toBeVisible();
    expect(screen.getByText(/44% solved/)).toBeVisible();
  });

  it("appends cursor pages, retains repeated attempts and avoids duplicate submission IDs", async () => {
    const { items } = createRepeatedPracticeFixture();
    vi.mocked(getPracticeSubmissions)
      .mockResolvedValueOnce({ items: items.slice(0, 2), nextCursor: "opaque-next" })
      .mockResolvedValueOnce({ items: items.slice(1) });
    render(<PracticeAnalytics profileId="owner" />);
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    fireEvent.click(await screen.findByRole("button", { name: "Load more submissions" }));
    await waitFor(() =>
      expect(screen.getAllByRole("link", { name: "Mirror Log" })).toHaveLength(3),
    );
    expect(getPracticeSubmissions).toHaveBeenLastCalledWith(
      "owner",
      "opaque-next",
      expect.any(AbortSignal),
    );
    expect(
      screen.queryByRole("button", { name: "Load more submissions" }),
    ).not.toBeInTheDocument();
  });

  it("retains history and retries the same cursor after a page failure", async () => {
    const { items } = createRepeatedPracticeFixture();
    vi.mocked(getPracticeSubmissions)
      .mockResolvedValueOnce({ items: [items[0]], nextCursor: "next" })
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce({ items: items.slice(1) });
    render(<PracticeAnalytics profileId="owner" />);
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    fireEvent.click(await screen.findByRole("button", { name: "Load more submissions" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry history" }));
    expect(screen.getByRole("link", { name: "Mirror Log" })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getAllByRole("link", { name: "Mirror Log" })).toHaveLength(3),
    );
    expect(
      vi.mocked(getPracticeSubmissions).mock.calls.map(([, cursor]) => cursor),
    ).toEqual([undefined, "next", "next"]);
  });

  it("retries an initial history error while keeping summary totals", async () => {
    vi.mocked(getPracticeSubmissions)
      .mockRejectedValueOnce(new Error("Unavailable"))
      .mockResolvedValueOnce({ items: [createPracticeSubmissionFixture()] });
    render(<PracticeAnalytics profileId="owner" />);
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry history" }));
    expect(await screen.findByRole("link", { name: "Mirror Log" })).toBeInTheDocument();
    expect(total("Solved tasks")).toHaveTextContent("0");
    expect(getPracticeSummary).toHaveBeenCalledTimes(1);
  });

  it("retries summary independently of usable history", async () => {
    vi.mocked(getPracticeSummary)
      .mockRejectedValueOnce(new Error("Unavailable"))
      .mockResolvedValueOnce(createRepeatedPracticeFixture().summary);
    vi.mocked(getPracticeSubmissions).mockResolvedValue({
      items: [createPracticeSubmissionFixture()],
    });
    render(<PracticeAnalytics profileId="owner" />);
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry summary" }));
    expect(await screen.findByText("Solved tasks")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Mirror Log" })).toBeInTheDocument();
    expect(getPracticeSubmissions).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403])(
    "clears all private data when pagination returns %s",
    async (status) => {
      vi.mocked(getPracticeSummary).mockResolvedValue(
        createRepeatedPracticeFixture().summary,
      );
      vi.mocked(getPracticeSubmissions)
        .mockResolvedValueOnce({
          items: [createPracticeSubmissionFixture()],
          nextCursor: "next",
        })
        .mockRejectedValueOnce(new ManagementError("Denied", status));
      render(<PracticeAnalytics profileId="owner" />);
      fireEvent.click(screen.getByRole("button", { name: "History" }));
      fireEvent.click(
        await screen.findByRole("button", { name: "Load more submissions" }),
      );
      await screen.findByRole("alert");
      expect(screen.queryByText("Solved tasks")).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Mirror Log" })).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Retry history" }),
      ).not.toBeInTheDocument();
    },
  );

  it("aborts both pending requests and hides data when the viewer changes", async () => {
    const summary = deferred<PracticeSummary>();
    const history = deferred<PracticeSubmissionPage>();
    vi.mocked(getPracticeSummary).mockReturnValue(summary.promise);
    vi.mocked(getPracticeSubmissions).mockReturnValue(history.promise);
    const { rerender } = render(<PracticeAnalytics profileId="owner" />);
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    const summarySignal = vi.mocked(getPracticeSummary).mock.calls[0][1]!;
    const historySignal = vi.mocked(getPracticeSubmissions).mock.calls[0][2]!;
    vi.mocked(useViewerSession).mockReturnValue({
      ...useViewerSession(),
      viewer: createViewerFixture("other"),
    });
    rerender(<PracticeAnalytics profileId="owner" />);
    expect(summarySignal.aborted).toBe(true);
    expect(historySignal.aborted).toBe(true);
    await act(async () => {
      summary.resolve(createRepeatedPracticeFixture().summary);
      history.resolve({ items: [createPracticeSubmissionFixture()] });
    });
    expect(screen.queryByText("Solved tasks")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Mirror Log" })).not.toBeInTheDocument();
  });

  it("loads correctly through React Strict Mode's effect cleanup", async () => {
    render(
      <StrictMode>
        <PracticeAnalytics profileId="owner" />
      </StrictMode>,
    );
    expect(await screen.findByText("Solved tasks")).toBeInTheDocument();
    expect(screen.queryByText("Loading practice summary…")).not.toBeInTheDocument();
  });

  it.each(["isLoading", "isSigningOut"] as const)(
    "does not fetch while the session is %s",
    (flag) => {
      vi.mocked(useViewerSession).mockReturnValue({
        ...useViewerSession(),
        [flag]: true,
      });
      render(<PracticeAnalytics profileId="owner" />);
      expect(getPracticeSummary).not.toHaveBeenCalled();
      expect(getPracticeSubmissions).not.toHaveBeenCalled();
    },
  );

  it("ignores a late history response after summary access is denied", async () => {
    const pending = deferred<PracticeSubmissionPage>();
    vi.mocked(getPracticeSummary).mockRejectedValue(new ManagementError("Denied", 401));
    vi.mocked(getPracticeSubmissions).mockReturnValue(pending.promise);
    render(<PracticeAnalytics profileId="owner" />);
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    await screen.findByRole("alert");
    await act(async () =>
      pending.resolve({ items: [createPracticeSubmissionFixture()] }),
    );
    expect(screen.queryByRole("link", { name: "Mirror Log" })).not.toBeInTheDocument();
    expect(screen.queryByText("Solved tasks")).not.toBeInTheDocument();
  });

  it("does not request the same page twice while a load is pending", async () => {
    const { items } = createRepeatedPracticeFixture();
    const pending = deferred<PracticeSubmissionPage>();
    vi.mocked(getPracticeSubmissions)
      .mockResolvedValueOnce({ items: [items[0]], nextCursor: "next" })
      .mockReturnValueOnce(pending.promise);
    render(<PracticeAnalytics profileId="owner" />);
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    const more = await screen.findByRole("button", { name: "Load more submissions" });
    fireEvent.click(more);
    fireEvent.click(more);
    expect(getPracticeSubmissions).toHaveBeenCalledTimes(2);
    expect(more).toBeDisabled();
    await act(async () => pending.resolve({ items: items.slice(1) }));
    expect(screen.getAllByRole("link", { name: "Mirror Log" })).toHaveLength(3);
  });

  it("shows a pending status without inventing a verdict", async () => {
    vi.mocked(getPracticeSubmissions).mockResolvedValue({
      items: [createPracticeSubmissionFixture({ status: "processing", verdict: null })],
    });
    render(<PracticeAnalytics profileId="owner" />);
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    const history = await screen.findByRole("region", {
      name: "Practice submission history",
    });
    expect(await within(history).findByText("processing")).toBeInTheDocument();
    expect(within(history).queryByText("accepted")).not.toBeInTheDocument();
  });
});
