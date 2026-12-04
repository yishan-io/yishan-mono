import { useTabs } from "@renderer/app/contracts/tabs";
import { useCallback } from "react";
import { openSubagentSession } from "../../../runtime/agentSessions";

/**
 * Opens a sub-agent's child session of the given parent chat as a read-only
 * view in the pane opposite the parent's (the sub-agent shows beside its parent).
 */
export function useOpenSubagentSession(parentSessionId: string) {
  const tabs = useTabs();
  return useCallback(
    (target: { childSessionId: string; title: string }) => {
      const id = openSubagentSession({ parentSessionId, ...target });
      if (id) tabs.openInOppositePane(id, parentSessionId);
    },
    [parentSessionId, tabs],
  );
}
