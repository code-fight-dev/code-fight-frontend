import type { TournamentStanding } from "@/entities/tournament";

export function TournamentStandings({ standings }: { standings: TournamentStanding[] }) {
  return (
    <section className="app-surface overflow-x-auto rounded-2xl p-5">
      <h2 className="mb-4 text-xl font-semibold">Standings</h2>
      {standings.length === 0 ? (
        <p>No players have registered.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              {["Player", "Played", "Wins", "Draws", "Points"].map((heading) => (
                <th key={heading} scope="col">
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
                <th scope="row" className="py-2 font-medium">
                  {entry.username}
                </th>
                <td>{entry.played}</td>
                <td>{entry.wins}</td>
                <td>{entry.draws}</td>
                <td>{entry.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
