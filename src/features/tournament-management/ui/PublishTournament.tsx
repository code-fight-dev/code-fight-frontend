"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  changeTournamentStatus,
  publishSharedProblemSet,
  publishSingleElimination,
  type TournamentDraft,
  type TournamentFormat,
} from "@/entities/tournament";
import { managementErrorMessage } from "@/shared/api/management";
import { Button } from "@/shared/ui/Button";
import { buildTournamentSchedule, EMPTY_SCHEDULE } from "../model/schedule";
import { TournamentScheduleFields } from "./TournamentScheduleFields";
import { ContestTaskSelector, MAX_CONTEST_PROBLEMS } from "./ContestTaskSelector";

export function PublishTournament({
  draft,
  tasks,
  disabled,
}: {
  draft: TournamentDraft;
  tasks: { slug: string; title: string }[];
  disabled?: boolean;
}) {
  const router = useRouter();
  const [taskSlug, setTaskSlug] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState("");
  const [scheduled, setScheduled] = useState(false);
  const [schedule, setSchedule] = useState(EMPTY_SCHEDULE);
  const [format, setFormat] = useState<TournamentFormat>("round_robin");
  const [taskSlugs, setTaskSlugs] = useState<string[]>([]);
  const shared = format === "shared_problem_set";
  const elimination = format === "single_elimination";

  async function publish() {
    setPublishing(true);
    setError("");
    try {
      if (shared) {
        if (
          !taskSlugs.length ||
          taskSlugs.length > MAX_CONTEST_PROBLEMS ||
          new Set(taskSlugs).size !== taskSlugs.length
        )
          throw new Error("Select 1–20 distinct contest problems.");
        await publishSharedProblemSet(
          draft.id,
          draft.configVersion,
          taskSlugs,
          buildTournamentSchedule(schedule),
        );
      } else if (elimination) {
        await publishSingleElimination(
          draft.id,
          draft.configVersion,
          taskSlug,
          buildTournamentSchedule(schedule),
        );
      } else
        await changeTournamentStatus(
          draft.id,
          "published",
          draft.configVersion,
          taskSlug,
          scheduled ? buildTournamentSchedule(schedule) : undefined,
        );
      router.push("/tournaments/" + draft.id);
    } catch (error) {
      setError(managementErrorMessage(error));
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div className="grid gap-3 border-t border-(--app-control-secondary-border) pt-4">
      <label className="grid gap-2">
        Tournament format
        <select
          value={format}
          disabled={disabled || publishing}
          onChange={(event) => setFormat(event.target.value as TournamentFormat)}
          className="rounded-xl border border-(--app-control-secondary-border) bg-(--app-control-secondary-bg) px-3 py-2"
        >
          <option value="round_robin">Round-robin duels</option>
          <option value="shared_problem_set">Shared problem-set</option>
          <option value="single_elimination">Single-elimination duels</option>
        </select>
      </label>
      {shared ? (
        <ContestTaskSelector
          tasks={tasks}
          value={taskSlugs}
          disabled={Boolean(disabled || publishing)}
          onChange={setTaskSlugs}
        />
      ) : (
        <>
          <label className="grid gap-2">
            Tournament challenge
            <select
              className="rounded-xl border border-(--app-control-secondary-border) bg-(--app-control-secondary-bg) px-3 py-2"
              value={taskSlug}
              disabled={disabled || publishing}
              onChange={(event) => setTaskSlug(event.target.value)}
            >
              <option value="">Select a challenge</option>
              {tasks.map((task) => (
                <option key={task.slug} value={task.slug}>
                  {task.title}
                </option>
              ))}
            </select>
          </label>
          {!elimination && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={scheduled}
                disabled={disabled || publishing}
                onChange={(event) => setScheduled(event.target.checked)}
              />
              Schedule automatic start and end
            </label>
          )}
        </>
      )}
      {(shared || elimination || scheduled) && (
        <TournamentScheduleFields
          values={schedule}
          disabled={Boolean(disabled || publishing)}
          onChange={setSchedule}
        />
      )}
      {error && <p role="alert">{error}</p>}
      <Button
        type="button"
        disabled={disabled || (shared ? !taskSlugs.length : !taskSlug) || publishing}
        onClick={() => void publish()}
      >
        {publishing ? "Publishing…" : "Publish and open registration"}
      </Button>
    </div>
  );
}
