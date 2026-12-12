import { ContestWorkspace } from "@/views/challenges/ui/ContestWorkspace";

export default async function ContestProblemPage({
  params,
}: {
  params: Promise<{ id: string; taskId: string }>;
}) {
  const { id, taskId } = await params;
  return <ContestWorkspace id={id} taskId={taskId} />;
}
