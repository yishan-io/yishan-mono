import { useShallow } from "zustand/react/shallow";
import type { RunningSubagent } from "../../../chat/subagentRuns";
import { agentChatStore } from "../../../state/agentChatStore";
import { cancelSubagentRun } from "./cancelSubagentRun";
import { useOpenSubagentSession } from "./useOpenSubagentSession";

/** Provides subagent rows plus their open and cancellation command handlers. */
export function useSubagentActions(tabId: string) {
  const openSubagentSession = useOpenSubagentSession(tabId);
  const { sessionId, runningSubagents, subagentProgressTargets, subagentCancelStates } = agentChatStore(
    useShallow((state) => {
      const session = state.sessionsByTabId[tabId];
      return {
        sessionId: session?.sessionId ?? null,
        runningSubagents: session?.runningSubagents ?? [],
        subagentProgressTargets: session?.subagentProgressTargets ?? [],
        subagentCancelStates: session?.subagentCancelStates ?? {},
      };
    }),
  );

  const handleOpenSubagent = (subagent: RunningSubagent) => {
    // A call that has not reported its session yet may be the only one of its agent at work.
    const targets = subagentProgressTargets.filter((target) => target.agentName === subagent.agentName);
    const childSessionId = subagent.childSessionId ?? (targets.length === 1 ? targets[0]?.childSessionId : undefined);
    if (childSessionId) openSubagentSession({ childSessionId, title: subagent.title });
  };

  const handleCancelSubagent = async (subagent: RunningSubagent) => {
    if (!sessionId) return;
    const { rowId: rowKey, agentId, agentName, childSessionId } = subagent;
    await cancelSubagentRun({ tabId, sessionId, rowKey, agentId, agentName, childSessionId });
  };

  return { runningSubagents, subagentCancelStates, handleOpenSubagent, handleCancelSubagent };
}
