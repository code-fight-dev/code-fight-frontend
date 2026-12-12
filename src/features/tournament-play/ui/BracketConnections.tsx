"use client";

import { useEffect, useState, type RefObject } from "react";
import type { TournamentBracketSlot } from "@/entities/tournament";

export function BracketConnections({
  container,
  slots,
}: {
  container: RefObject<HTMLDivElement | null>;
  slots: TournamentBracketSlot[];
}) {
  const [paths, setPaths] = useState<
    { id: string; destination: string; side: number; d: string }[]
  >([]);
  useEffect(() => {
    const root = container.current;
    if (!root) return;
    const cards = new Map(
      Array.from(root.querySelectorAll<HTMLElement>("[data-bracket-slot-id]")).map(
        (card) => [card.dataset.bracketSlotId, card],
      ),
    );
    const update = () => {
      const bounds = root.getBoundingClientRect();
      setPaths(
        slots.flatMap((slot) => {
          if (!slot.nextSlotId || !slot.nextSlotSide) return [];
          const from = cards.get(slot.id)?.getBoundingClientRect();
          const to = cards
            .get(slot.nextSlotId)
            ?.querySelector<HTMLElement>(`[data-bracket-side="${slot.nextSlotSide}"]`)
            ?.getBoundingClientRect();
          if (!from || !to) return [];
          const x1 = from.right - bounds.left;
          const y1 = from.top + from.height / 2 - bounds.top;
          const x2 = to.left - bounds.left;
          const y2 = to.top + to.height / 2 - bounds.top;
          return [
            {
              id: slot.id,
              destination: slot.nextSlotId,
              side: slot.nextSlotSide,
              d: `M ${x1} ${y1} H ${(x1 + x2) / 2} V ${y2} H ${x2}`,
            },
          ];
        }),
      );
    };
    const timer = window.setTimeout(update, 0);
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(root);
    cards.forEach((card) => observer?.observe(card));
    window.addEventListener("resize", update);
    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [container, slots]);
  return (
    <svg
      aria-hidden="true"
      data-bracket-connections=""
      className="pointer-events-none absolute inset-0 hidden h-full w-full text-(--app-text-faint) lg:block"
    >
      {paths.map((path) => (
        <path
          key={path.id}
          d={path.d}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          data-from-slot={path.id}
          data-to-slot={path.destination}
          data-to-side={path.side}
        />
      ))}
    </svg>
  );
}
