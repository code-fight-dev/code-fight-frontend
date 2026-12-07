import { TournamentList } from "@/features/tournament-play/TournamentList";
import { Container } from "@/shared/ui/Container";

export default function TournamentsPage() {
  return (
    <section className="py-10 sm:py-12">
      <Container>
        <h1 className="mb-3 text-3xl font-semibold sm:text-4xl">Tournaments</h1>
        <TournamentList />
      </Container>
    </section>
  );
}
