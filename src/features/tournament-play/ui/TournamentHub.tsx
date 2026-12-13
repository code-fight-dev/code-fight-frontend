"use client";

import { useState } from "react";
import { Search, SlidersHorizontal, Trophy } from "lucide-react";
import type { PublishedTournament } from "@/entities/tournament";
import { Button } from "@/shared/ui/Button";
import {
  filterTournamentCatalog,
  getFeaturedTournament,
  type TournamentCategory,
} from "../model/catalog";
import type { useTournamentHistory } from "../model/useTournamentHistory";
import { TournamentHistoryPanel } from "../TournamentHistory";
import { TournamentCard } from "./TournamentCard";

export function TournamentHub({
  items,
  history,
}: {
  items: PublishedTournament[];
  history?: ReturnType<typeof useTournamentHistory>;
}) {
  const [selected, setSelected] = useState<TournamentCategory | null>(null);
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState("");
  const [visible, setVisible] = useState(12);
  const category =
    selected ??
    (items.some((item) => item.status === "running")
      ? "live"
      : items.some((item) => item.status === "published")
        ? "upcoming"
        : "completed");
  const participation = history?.page.items ?? [];
  const mine = participation.map((entry) => ({
    ...entry,
    id: entry.tournamentId,
    completedAt: entry.completedAt ?? null,
  }));
  const filtered =
    category === "mine"
      ? filterTournamentCatalog(mine, category, query, format)
      : filterTournamentCatalog(items, category, query, format);
  const featured =
    !query && !format && (category === "live" || category === "upcoming")
      ? getFeaturedTournament(
          items.filter(
            (item) => item.status === (category === "live" ? "running" : "published"),
          ),
        )
      : undefined;
  const categories: { value: TournamentCategory; label: string }[] = [
    { value: "upcoming", label: "Upcoming" },
    { value: "live", label: "Live" },
    { value: "completed", label: "Completed" },
    ...(history ? [{ value: "mine" as const, label: "My Contests" }] : []),
  ];
  function choose(value: TournamentCategory) {
    setSelected(value);
    setVisible(12);
  }
  return (
    <div className="grid min-w-0">
      {featured && (
        <section aria-label="Featured tournament" className="mb-5">
          <p className="mb-3 inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-(--app-text-muted) uppercase">
            <Trophy aria-hidden="true" className="h-4 w-4 text-(--app-accent-text)" />
            {featured.status === "running" ? "Compete now" : "Up next"}
          </p>
          <TournamentCard
            tournament={featured}
            featured
            participating={participation.some(
              (entry) => entry.tournamentId === featured.id,
            )}
          />
        </section>
      )}
      <section aria-label="Tournament catalog" className="min-w-0 not-last:mb-8">
        <div
          role="group"
          aria-label="Competition category"
          className="mb-5 flex flex-wrap gap-2"
        >
          {categories.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={category === item.value}
              onClick={() => choose(item.value)}
              className="tournament-category tournament-focus rounded-lg px-4 py-2.5 text-sm font-semibold"
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="mb-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_15rem]">
          <label className="tournament-input flex min-w-0 items-center gap-2 rounded-xl px-3">
            <Search
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-(--app-text-muted)"
            />
            <span className="sr-only">Search loaded tournaments</span>
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setVisible(12);
              }}
              placeholder="Search loaded tournaments"
              className="tournament-focus min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"
            />
          </label>
          <label className="tournament-input flex items-center gap-2 rounded-xl px-3">
            <SlidersHorizontal
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-(--app-text-muted)"
            />
            <span className="sr-only">Tournament format filter</span>
            <select
              value={format}
              onChange={(event) => {
                setFormat(event.target.value);
                setVisible(12);
              }}
              className="tournament-focus min-w-0 flex-1 bg-transparent py-3 text-sm"
            >
              <option value="">All formats</option>
              <option value="shared_problem_set">Problem-set contest</option>
              <option value="single_elimination">Single elimination</option>
              <option value="round_robin">Round robin</option>
            </select>
          </label>
        </div>
        <p className="mb-5 text-xs leading-5 text-(--app-text-muted)">
          {category === "mine"
            ? "Your loaded participation history. Load more history to include older contests."
            : "Search and filters apply to this loaded list only. The server returns up to 50 recent tournaments."}
        </p>
        {category === "mine" && history ? (
          <TournamentHistoryPanel
            emptyMessage={
              query || format
                ? "No matching tournaments in this loaded history."
                : undefined
            }
            history={{
              ...history,
              page: {
                ...history.page,
                items: participation.filter((entry) =>
                  filtered.some((item) => item.id === entry.tournamentId),
                ),
              },
            }}
          />
        ) : filtered.length ? (
          <ul className="grid min-w-0 gap-4 md:grid-cols-2">
            {filtered.slice(0, visible).map((item) => (
              <li key={item.id} className="min-w-0">
                <TournamentCard
                  tournament={item}
                  participating={participation.some(
                    (entry) => entry.tournamentId === item.id,
                  )}
                />
              </li>
            ))}
          </ul>
        ) : (
          <div className="tournament-card rounded-xl p-6">
            <h2 className="font-semibold">
              {query || format
                ? "No matching tournaments in this list"
                : `No ${category} tournaments in this list`}
            </h2>
            <p className="mt-2 text-sm text-(--app-text-muted)">
              Try another category or return when new competitions are published.
            </p>
            {(query || format) && (
              <Button
                variant="secondary"
                className="mt-4"
                onClick={() => {
                  setQuery("");
                  setFormat("");
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
        )}
        {category !== "mine" && filtered.length > visible && (
          <Button
            variant="secondary"
            className="mt-5"
            onClick={() => setVisible((count) => count + 12)}
          >
            Show more loaded tournaments
          </Button>
        )}
      </section>
      {history && category !== "mine" && (
        <TournamentHistoryPanel
          history={history}
          compact
          onViewAll={() => choose("mine")}
        />
      )}
    </div>
  );
}
