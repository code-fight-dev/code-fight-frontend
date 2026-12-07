"use client";

import { useState } from "react";
import { Button } from "@/shared/ui/Button";

export const MAX_CONTEST_PROBLEMS = 20;

export function ContestTaskSelector({
  tasks,
  value,
  disabled,
  onChange,
}: {
  tasks: { slug: string; title: string }[];
  value: string[];
  disabled: boolean;
  onChange: (slugs: string[]) => void;
}) {
  const [selected, setSelected] = useState("");
  function move(index: number, offset: number) {
    const next = [...value];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    onChange(next);
  }
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3">
      <legend className="mb-3 font-medium">Contest problems (1–20)</legend>
      <label className="grid gap-2 text-sm">
        Add a challenge
        <select
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
          className="min-w-0 rounded-xl border border-(--app-control-secondary-border) bg-(--app-control-secondary-bg) px-3 py-2"
        >
          <option value="">Select a challenge</option>
          {tasks
            .filter((task) => !value.includes(task.slug))
            .map((task) => (
              <option key={task.slug} value={task.slug}>
                {task.title}
              </option>
            ))}
        </select>
      </label>
      <Button
        variant="secondary"
        disabled={
          disabled ||
          !selected ||
          value.includes(selected) ||
          value.length >= MAX_CONTEST_PROBLEMS
        }
        onClick={() => {
          onChange([...value, selected]);
          setSelected("");
        }}
      >
        Add problem
      </Button>
      <ol className="space-y-3">
        {value.map((slug, index) => {
          const title = tasks.find((task) => task.slug === slug)?.title ?? slug;
          return (
            <li
              key={slug}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--app-control-secondary-border) p-3"
            >
              <span className="min-w-0 wrap-break-word">
                {index + 1}. {title}
              </span>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="ghost"
                  aria-label={`Move ${title} up`}
                  disabled={disabled || index === 0}
                  onClick={() => move(index, -1)}
                >
                  ↑
                </Button>
                <Button
                  variant="ghost"
                  aria-label={`Move ${title} down`}
                  disabled={disabled || index === value.length - 1}
                  onClick={() => move(index, 1)}
                >
                  ↓
                </Button>
                <Button
                  variant="ghost"
                  aria-label={`Remove ${title}`}
                  onClick={() => onChange(value.filter((item) => item !== slug))}
                >
                  Remove
                </Button>
              </div>
            </li>
          );
        })}
      </ol>
      {value.length === MAX_CONTEST_PROBLEMS && (
        <p className="text-sm">Maximum of 20 problems selected.</p>
      )}
    </fieldset>
  );
}
