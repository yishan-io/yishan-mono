import { useCallback } from "react";
import { useShallow } from "zustand/react/shallow";
import { type RunningSubagentSummary, findMatchingRunningSubagent } from "../../../chat/agentChatSubagents";
import { cancelSubagentRun } from "../../../commands/agentChatSubagentCommands";
import { fetchAgentMessages } from "../../../runtime/agentSessionRuntime";
import { agentChatStore } from "../../../state/agentChatStore";
import { useOpenSubagentSession } from "./useOpenSubagentSession";

/** Provides subagent rows plus their open and cancellation command handlers. */
export function useAgentChatSubagentActions(tabId: string) {
  const openSubagentSession = useOpenSubagentSession(tabId);
  const { sessionId, runningSubagents, subagentSessionEndedAtMs, subagentProgressTargets, subagentCancelStates } =
    agentChatStore(
      useShallow((state) => {
        const session = state.sessionsByTabId[tabId];
        return {
          sessionId: session?.sessionId ?? null,
          subagentSessionEndedAtMs: session?.subagentSessionEndedAtMs ?? null,
          runningSubagents: session?.runningSubagents ?? [],
          subagentProgressTargets: session?.subagentProgressTargets ?? [],
          subagentCancelStates: session?.subagentCancelStates ?? {},
        };
      }),
    );
  const handleOpenSubagent = useCallback(
    async (subagent: RunningSubagentSummary) => {
      console.debug("[AgentChatView] subagent open requested", {
        tabId,
        sessionId,
        subagent,
        subagentProgressTargets,
      });
      let childSessionId = subagent.childSessionId;
      let title = subagent.title;
      if (!childSessionId && sessionId) {
        await fetchAgentMessages({ tabId, sessionId });
        const refreshedRunningSubagents = agentChatStore.getState().sessionsByTabId[tabId]?.runningSubagents ?? [];
        const refreshedSubagent = findMatchingRunningSubagent(refreshedRunningSubagents, subagent);
        childSessionId = refreshedSubagent?.childSessionId;
        title = refreshedSubagent?.title ?? title;
        console.debug("[AgentChatView] subagent open transcript refresh resolved", {
          tabId,
          refreshedRunningSubagents,
          refreshedSubagent,
          childSessionId,
        });
      }
      if (!childSessionId) {
        const matchingProgressTargets = subagentProgressTargets.filter(
          (target) => target.agentName === subagent.agentName,
        );
        if (matchingProgressTargets.length === 1) childSessionId = matchingProgressTargets[0]?.childSessionId;
        console.debug("[AgentChatView] subagent open progress target resolved", {
          tabId,
          matchingProgressTargets,
          childSessionId,
        });
      }
      if (!childSessionId) {
        console.debug("[AgentChatView] subagent open skipped: unresolved child session", {
          tabId,
          subagent,
          subagentProgressTargets,
        });
        return;
      }
      openSubagentSession({ childSessionId, title });
    },
    [openSubagentSession, sessionId, subagentProgressTargets, tabId],
  );
  const handleCancelSubagent = useCallback(
    async (subagent: RunningSubagentSummary) => {
      if (!sessionId) return;
      // Prefer the row's real ids; a live run whose lifecycle entry has not
      // reached the store yet resolves its target from a unique progress-widget
      // match (the manager's real agentId). Nothing is silently dropped: rows
      // with no resolvable target surface an explicit failure in the command.
      let agentId = subagent.agentId;
      let childSessionId = subagent.childSessionId;
      if (!agentId && !childSessionId) {
        const matchingProgressTargets = subagentProgressTargets.filter(
          (target) => target.agentName === subagent.agentName,
        );
        if (matchingProgressTargets.length === 1) {
          agentId = matchingProgressTargets[0]?.agentId;
          childSessionId = matchingProgressTargets[0]?.childSessionId;
        }
      }
      await cancelSubagentRun({
        tabId,
        sessionId,
        rowKey: subagent.childSessionId ?? subagent.rowId,
        agentId,
        agentName: subagent.agentName,
        childSessionId,
      });
    },
    [sessionId, subagentProgressTargets, tabId],
  );

  return {
    runningSubagents,
    subagentSessionEndedAtMs,
    subagentProgressTargets,
    subagentCancelStates,
    handleOpenSubagent,
    handleCancelSubagent,
  };
}
