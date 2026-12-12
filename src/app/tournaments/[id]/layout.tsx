import type { ReactNode } from "react";
import { ContestDraftProvider } from "@/views/challenges/model/ContestDraftProvider";

export default function TournamentLayout({ children }: { children: ReactNode }) {
  return <ContestDraftProvider>{children}</ContestDraftProvider>;
}
