import { expect, type Page } from "@playwright/test";

export async function bracketGeometry(page: Page) {
  return page
    .getByRole("region", { name: "Tournament bracket", exact: true })
    .evaluate((region) => {
      const svg = region.querySelector("svg[data-bracket-connections]")!;
      const grid = svg.parentElement!;
      const scroller = grid.parentElement!;
      const bounds = grid.getBoundingClientRect();
      const edges = Array.from(svg.querySelectorAll("path")).map((path) => {
        const from = grid
          .querySelector<HTMLElement>(
            `[data-bracket-slot-id="${path.dataset.fromSlot}"]`,
          )!
          .getBoundingClientRect();
        const to = grid
          .querySelector<HTMLElement>(
            `[data-bracket-slot-id="${path.dataset.toSlot}"] [data-bracket-side="${path.dataset.toSide}"]`,
          )!
          .getBoundingClientRect();
        const box = path.getBBox();
        const start = path.getPointAtLength(0);
        const end = path.getPointAtLength(path.getTotalLength());
        return {
          from: path.dataset.fromSlot,
          to: path.dataset.toSlot,
          side: path.dataset.toSide,
          delta: Math.max(
            Math.abs(start.x - (from.right - bounds.left)),
            Math.abs(start.y - (from.top + from.height / 2 - bounds.top)),
            Math.abs(end.x - (to.left - bounds.left)),
            Math.abs(end.y - (to.top + to.height / 2 - bounds.top)),
          ),
          outsideSvg:
            box.x < -1 ||
            box.y < -1 ||
            box.x + box.width > svg.getBoundingClientRect().width + 1 ||
            box.y + box.height > svg.getBoundingClientRect().height + 1,
        };
      });
      return {
        viewport: { width: innerWidth, height: innerHeight },
        grid: {
          width: bounds.width,
          height: bounds.height,
          scrollWidth: grid.scrollWidth,
        },
        scroller: {
          width: scroller.clientWidth,
          scrollWidth: scroller.scrollWidth,
          scrollLeft: scroller.scrollLeft,
        },
        svg: {
          visible: getComputedStyle(svg).display !== "none",
          width: svg.getBoundingClientRect().width,
          height: svg.getBoundingClientRect().height,
        },
        pageOverflow: document.documentElement.scrollWidth > innerWidth,
        overflowingCards: Array.from(
          grid.querySelectorAll<HTMLElement>(
            "article, article li, article button, article a",
          ),
        )
          .filter((node) => node.scrollWidth > node.clientWidth + 1)
          .map((node) => ({
            tag: node.tagName,
            text: node.textContent,
            width: node.clientWidth,
            scrollWidth: node.scrollWidth,
          })),
        edges,
      };
    });
}

export async function expectBracketGeometry(page: Page, count: number) {
  const region = page.getByRole("region", { name: "Tournament bracket", exact: true });
  await expect(region.locator("svg[data-bracket-connections] path")).toHaveCount(
    count - 1,
  );
  await expect
    .poll(async () => {
      const geometry = await bracketGeometry(page);
      return (
        !geometry.pageOverflow &&
        geometry.overflowingCards.length === 0 &&
        (!geometry.svg.visible ||
          (geometry.edges.every((edge) => edge.delta < 1 && !edge.outsideSvg) &&
            geometry.svg.width >= geometry.grid.scrollWidth - 1))
      );
    })
    .toBe(true);
}
