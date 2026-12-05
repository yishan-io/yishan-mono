import { useShallow } from "zustand/react/shallow";
import type { RunningSubagent } from "../../../chat/subagentRuns";
import { stopYsSubagent } from "../../../runtime/ysSubagentCommands";
import { agentChatStore } from "../../../state/agentChatStore";
import { useOpenSubagentSession } from "./useOpenSubagentSession";

/** Provides subagent rows plus their open and cancellation command handlers. */
export function useSubagentActions(tabId: string) {
  const openSubagentSession = useOpenSubagentSession(tabId);
  const { sessionId, runningSubagents, subagentCancelStates } = agentChatStore(
    useShallow((state) => {
      const session = state.sessionsByTabId[tabId];
      return {
        sessionId: session?.sessionId ?? null,
        runningSubagents: session?.runningSubagents ?? [],
        subagentCancelStates: session?.subagentCancelStates ?? {},
      };
    }),
  );

  const handleOpenSubagent = (subagent: RunningSubagent) => {
    // A call whose run has not started yet has no session to open.
    if (subagent.childSessionId)
      openSubagentSession({ childSessionId: subagent.childSessionId, title: subagent.title });
  };

  const handleCancelSubagent = async (subagent: RunningSubagent) => {
    const { childSessionId, agentId } = subagent;
    if (!sessionId || !childSessionId) return;
    // The Yishan agent's runs carry their run id as the agent id.
    if (agentId) await stopYsSubagent(tabId, { childSessionId, runId: agentId });
  };

  return { runningSubagents, subagentCancelStates, handleOpenSubagent, handleCancelSubagent };
}
