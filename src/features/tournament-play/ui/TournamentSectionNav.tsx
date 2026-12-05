"use client";

import { useEffect, useRef, useState } from "react";

export function TournamentSectionNav({
  sections,
}: {
  sections: { id: string; label: string }[];
}) {
  const signature = sections.map((section) => section.id).join(":");
  const handled = useRef<string | null>(null);
  const navigation = useRef<HTMLElement | null>(null);
  const [activeId, setActiveId] = useState(sections[0]?.id);
  const selected = sections.some((section) => section.id === activeId)
    ? activeId
    : sections[0]?.id;
  useEffect(() => {
    const ids = signature.split(":").filter(Boolean);
    let frame: number | null = null;
    const update = () => {
      frame = null;
      const line = Math.max(
        (navigation.current?.getBoundingClientRect().bottom ?? 0) + 16,
        Math.min(innerHeight * 0.35, 320),
      );
      const visible = ids
        .flatMap((id) => {
          const node = document.getElementById(id);
          return node?.getClientRects().length
            ? [{ id, top: node.getBoundingClientRect().top }]
            : [];
        })
        .sort((a, b) => a.top - b.top);
      const reached = visible.filter((section) => section.top <= line);
      const atBottom =
        scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
      setActiveId(
        (atBottom ? visible.at(-1) : reached.at(-1))?.id ?? visible[0]?.id ?? ids[0],
      );
    };
    const schedule = () => {
      if (frame === null) frame = requestAnimationFrame(update);
    };
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(document.body);
    schedule();
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      observer?.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [signature]);
  useEffect(() => {
    const align = () => {
      const hash = window.location.hash;
      if (!hash || handled.current === hash) return;
      let id: string;
      try {
        id = decodeURIComponent(hash.slice(1));
      } catch {
        return;
      }
      const target = document.getElementById(id);
      if (!target || target.getClientRects().length === 0) return;
      target.scrollIntoView({ block: "start", behavior: "instant" });
      handled.current = hash;
    };
    const timer = window.setTimeout(align, 0);
    window.addEventListener("hashchange", align);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("hashchange", align);
    };
  }, [signature]);
  return (
    <nav
      ref={navigation}
      aria-label="Tournament sections"
      className="tournament-section-nav sticky z-10 -mx-1 flex flex-wrap gap-1 rounded-xl p-1"
    >
      {sections.map((section) => (
        <a
          key={section.id}
          href={`#${section.id}`}
          aria-current={section.id === selected ? "location" : undefined}
          onClick={() => setActiveId(section.id)}
          className="tournament-focus rounded-lg px-3 py-2.5 text-sm font-medium text-(--app-text-muted) hover:text-(--app-text-strong)"
        >
          {section.label}
        </a>
      ))}
    </nav>
  );
}
