import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { NotificationBell } from "@/features/notifications/NotificationBell";
import { getNotifications, markNotificationsRead } from "@/features/notifications/api";

vi.mock("@/features/notifications/api", () => ({
  getNotifications: vi.fn(),
  markNotificationsRead: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

test("refreshes the signed-in inbox on an event and keeps read notifications in history", async () => {
  const stream = new EventTarget();
  const close = vi.fn();
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener = stream.addEventListener.bind(stream);
      close = close;
    },
  );
  const item = {
    id: "notice-1",
    kind: "tournament.match_scheduled",
    title: "Tournament match scheduled",
    message: "Local cup · Opponent: alex",
    href: "/arena/match/match-1",
    createdAt: "2026-11-24T19:00:00Z",
    deadlineAt: "2026-11-24T19:15:00Z",
    readAt: null,
  };
  const page = { items: [item], unread: 1, nextCursor: null };
  const get = vi.mocked(getNotifications);
  get.mockResolvedValue({ items: [], unread: 0, nextCursor: null });
  const unmount = render(<NotificationBell />).unmount;
  await waitFor(() => expect(get).toHaveBeenCalled());

  get.mockImplementation(async () => page);
  act(() => {
    stream.dispatchEvent(new Event("notifications.changed"));
  });
  const bell = await screen.findByRole("button", { name: "Notifications, 1 unread" });
  const user = userEvent.setup();
  await user.click(bell);
  expect(
    await screen.findByRole("link", { name: /Tournament match scheduled/ }),
  ).toHaveAttribute("href", item.href);
  expect(screen.getByText(/Ready by/)).toBeInTheDocument();

  vi.mocked(markNotificationsRead).mockImplementation(async () => {
    get.mockResolvedValue({
      unread: 0,
      nextCursor: null,
      items: [{ ...item, readAt: "2026-11-24T19:01:00Z" }],
    });
  });
  await user.click(screen.getByRole("button", { name: "Mark all as read" }));
  await waitFor(() => expect(markNotificationsRead).toHaveBeenCalledWith(undefined));
  expect(
    await screen.findByRole("button", { name: "Notifications" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: /Tournament match scheduled/ }),
  ).toBeInTheDocument();
  unmount();
  expect(close).toHaveBeenCalledOnce();
});

test("refreshes all loaded pages without resetting the history cursor", async () => {
  const get = vi.mocked(getNotifications);
  function item(id: string) {
    return {
      id,
      title: id,
      kind: "test",
      message: "Notification",
      href: "/arena",
      createdAt: "2026-11-24T19:00:00Z",
      deadlineAt: null,
      readAt: null,
    };
  }
  const first = item("First notification");
  const second = item("Older notification");
  get.mockImplementation(async (_, cursor) => ({
    items: cursor ? [second] : [first],
    unread: 2,
    nextCursor: cursor ? "older-cursor" : "first-cursor",
  }));
  const user = userEvent.setup();
  render(<NotificationBell />);
  await user.click(
    await screen.findByRole("button", { name: "Notifications, 2 unread" }),
  );
  await user.click(screen.getByRole("button", { name: "Load older notifications" }));
  await screen.findByRole("link", { name: /Older notification/ });

  const newest = item("New notification");
  get.mockImplementation(async (_, cursor) => {
    if (cursor === "new-cursor") {
      return { items: [first], unread: 2, nextCursor: "first-cursor" };
    }
    if (cursor === "first-cursor") {
      return {
        items: [{ ...second, readAt: "2026-11-24T19:01:00Z" }],
        unread: 2,
        nextCursor: "older-cursor",
      };
    }
    if (cursor === "older-cursor") {
      return { items: [item("Oldest notification")], unread: 2, nextCursor: null };
    }
    return { items: [newest], unread: 2, nextCursor: "new-cursor" };
  });
  act(() => window.dispatchEvent(new Event("focus")));
  await screen.findByRole("link", { name: /New notification/ });
  const older = screen.getByRole("link", { name: /Older notification/ });
  expect(older).toBeVisible();
  expect(older).not.toHaveAccessibleName(/Unread:/);
  expect(screen.getAllByRole("link")).toHaveLength(3);
  await user.click(screen.getByRole("button", { name: "Load older notifications" }));
  await screen.findByRole("link", { name: /Oldest notification/ });
  expect(get).toHaveBeenLastCalledWith(expect.any(AbortSignal), "older-cursor");
});

test.each(["before", "during"])(
  "refreshes the inbox after loading older notifications when focus returns %s pagination",
  async (focusTiming) => {
    const get = vi.mocked(getNotifications);
    const olderCursor = "older";
    const blankPage = { items: [], unread: 0, nextCursor: olderCursor };
    let resolveOlder!: () => void;
    const olderResponse = new Promise<Awaited<ReturnType<typeof getNotifications>>>(
      (resolve) => {
        resolveOlder = () =>
          resolve({
            unread: 0,
            nextCursor: null,
            items: [
              {
                id: "older-notice",
                kind: "test",
                title: "Older notification",
                message: "Notification",
                href: "/arena",
                createdAt: "2026-11-24T19:00:00Z",
                deadlineAt: null,
                readAt: null,
              },
            ],
          });
      },
    );
    get.mockImplementation(async (_, cursor) =>
      cursor === olderCursor ? olderResponse : blankPage,
    );
    const user = userEvent.setup();
    render(<NotificationBell />);
    await user.click(screen.getByRole("button", { name: "Notifications" }));
    const loadOlder = await screen.findByRole("button", {
      name: "Load older notifications",
    });
    if (focusTiming === "before") {
      get.mockImplementationOnce(
        (signal) =>
          new Promise((resolve) => {
            signal?.addEventListener("abort", () => resolve(blankPage), { once: true });
          }),
      );
      act(() => window.dispatchEvent(new Event("focus")));
    }
    const interruptedRefresh = get.mock.calls.at(-1)?.[0];
    await user.click(loadOlder);
    const signal = get.mock.calls.at(-1)?.[0];
    expect(get).toHaveBeenLastCalledWith(signal, olderCursor);
    const callsBeforeFocus = get.mock.calls.length;

    if (focusTiming === "during") {
      act(() => window.dispatchEvent(new Event("focus")));
      expect(get).toHaveBeenCalledTimes(callsBeforeFocus);
    } else {
      expect(interruptedRefresh?.aborted).toBe(true);
    }
    expect(signal?.aborted).toBe(false);

    resolveOlder();
    expect(await screen.findByRole("link", { name: /Older notification/ })).toBeVisible();
    await waitFor(() => expect(get.mock.calls.length).toBeGreaterThan(callsBeforeFocus));
  },
);
