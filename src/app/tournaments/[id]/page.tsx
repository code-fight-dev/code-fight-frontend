import Link from "next/link";
import { TournamentBoardView } from "@/features/tournament-play/TournamentBoardView";
import { Container } from "@/shared/ui/Container";

export default async function TournamentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <section className="py-8 sm:py-10">
      <Container>
        <Link
          href="/tournaments"
          className="tournament-focus mb-6 inline-block text-sm text-(--app-text-muted) hover:text-(--app-text-strong)"
        >
          All tournaments
        </Link>
        <TournamentBoardView id={id} />
      </Container>
    </section>
  );
}
