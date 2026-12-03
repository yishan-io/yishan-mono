import { GitChangeTotals } from "@renderer/ui/git/GitChangeTotals";
import { useChangeTotals } from "../../hooks/useChangeTotals";

/** The lines a workspace added and deleted, for its row in the navigator. */
export function WorkspaceChangeTotals({ workspaceId }: { workspaceId: string }) {
  const { additions, deletions } = useChangeTotals(workspaceId);
  return (
    <GitChangeTotals testId={`workspace-change-totals-${workspaceId}`} additions={additions} deletions={deletions} />
  );
}
