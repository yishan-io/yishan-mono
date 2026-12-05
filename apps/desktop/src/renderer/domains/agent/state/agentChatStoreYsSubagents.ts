import type { SubagentRun as WireSubagentRun } from "@shared/contracts/generated/daemon";
import { type Draft, castDraft } from "immer";
import type { AgentChatStoreState } from "./agentChatStore";
import { refreshSessionTranscript } from "./agentChatStoreTranscript";

/** Keeps the Yishan agent's subagent runs of a parent chat; the transcript is rebuilt from them. */
export function createYsSubagentActions(
  set: (recipe: (state: Draft<AgentChatStoreState>) => void) => void,
): Pick<AgentChatStoreState, "replaceYsSubagentRuns" | "putYsSubagentRun"> {
  return {
    replaceYsSubagentRuns: (tabId, runs) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        session.ysSubagentRuns = castDraft(Object.fromEntries(runs.map((run) => [run.runId, run])));
        refreshSessionTranscript(session);
      });
    },
    putYsSubagentRun: (tabId, run: WireSubagentRun) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        session.ysSubagentRuns[run.runId] = castDraft(run);
        refreshSessionTranscript(session);
      });
    },
  };
}
