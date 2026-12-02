import { formatContestPenalty, type TournamentStanding } from "@/entities/tournament";
import { ContestRatingChange } from "@/entities/tournament/ui/ContestRatingChange";

export function TournamentStandings({
  standings,
  format,
}: {
  standings: TournamentStanding[];
  format?: string;
}) {
  const shared = format === "shared_problem_set";
  return (
    <section className="app-surface overflow-x-auto rounded-2xl p-5">
      <h2 className="mb-4 text-xl font-semibold">Standings</h2>
      {standings.length === 0 ? (
        <p>No players have registered.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              {[
                "Rank",
                "Player",
                ...(shared
                  ? ["Solved", "Penalty", "Judged submissions"]
                  : ["Played", "Wins", "Draws", "Points"]),
                "Contest rating",
              ].map((heading) => (
                <th key={heading} scope="col" className="px-2 first:pl-0 last:pr-0">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {standings.map((entry) => (
              <tr
                key={entry.userId}
                className="border-t border-(--app-control-secondary-border)"
              >
                <td className="py-2 pr-2">
                  {entry.rank == null ? "—" : `#${entry.rank}`}
                </td>
                <th scope="row" className="px-2 py-2 font-medium">
                  {entry.username}
                </th>
                {shared ? (
                  <>
                    <td className="px-2">{entry.solved ?? "—"}</td>
                    <td className="px-2 whitespace-nowrap">
                      {formatContestPenalty(entry.penaltySeconds)}
                    </td>
                    <td className="px-2">{entry.judgedSubmissions ?? "—"}</td>
                  </>
                ) : (
                  <>
                    <td className="px-2">{entry.played}</td>
                    <td className="px-2">{entry.wins}</td>
                    <td className="px-2">{entry.draws}</td>
                    <td className="px-2">{entry.points}</td>
                  </>
                )}
                <td className="pl-2">
                  <ContestRatingChange {...entry} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
