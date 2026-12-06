import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentViewerServer } from "@/entities/viewer/server";
import { TournamentReplayPageView } from "@/views/tournament-replay";

export const metadata: Metadata = {
  title: "Contest Replay | CodeFight",
  robots: { index: false, follow: false },
};

export default async function ContestReplayPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; taskId: string }>;
  searchParams: Promise<{ userId?: string }>;
}) {
  if (!(await getCurrentViewerServer())) redirect("/signin");
  const { id, taskId } = await params;
  const { userId } = await searchParams;
  return <TournamentReplayPageView id={id} taskId={taskId} userId={userId} />;
}
