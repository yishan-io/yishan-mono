import { daemonClient } from "@renderer/transport/daemon";
import { useEffect } from "react";
import { workspaceStore } from "../state/workspaceStore";

/** Tells the daemon which workspace is selected. */
export function useReportActiveWorkspace(): void {
  const workspaceId = workspaceStore((state) => state.activeWorkspaceId);

  useEffect(() => {
    // fire-and-forget: the next selection reports again.
    void daemonClient.call("workspace.setActive", { workspaceId: workspaceId || undefined });
  }, [workspaceId]);
}
