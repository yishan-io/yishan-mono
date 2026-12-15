import type { BackgroundCommandState } from "@yishan-io/core/agentChat";
import type { BackgroundCommand } from "@yishan-io/core/daemon/generated";
import type { Draft } from "immer";
import type { AgentChatStoreState } from "./agentChatStore";
import { refreshSessionTranscript } from "./agentChatStoreTranscript";

/** Keeps a chat's background commands by the call that started them; the transcript is rebuilt from them. */
export function createBackgroundCommandActions(
  set: (recipe: (state: Draft<AgentChatStoreState>) => void) => void,
): Pick<AgentChatStoreState, "replaceBackgroundCommands" | "putBackgroundCommand"> {
  return {
    replaceBackgroundCommands: (tabId, commands) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        session.backgroundCommands = Object.fromEntries(
          commands.filter((command) => command.toolCallId).map((command) => [command.toolCallId, toState(command)]),
        );
        refreshSessionTranscript(session);
      });
    },
    putBackgroundCommand: (tabId, command) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session || !command.toolCallId) return;
        session.backgroundCommands[command.toolCallId] = toState(command);
        refreshSessionTranscript(session);
      });
    },
  };
}

/** The daemon's status, read as one the card knows; an unknown end shows as failed. */
function toState(command: BackgroundCommand): BackgroundCommandState {
  const status =
    command.status === "running" || command.status === "completed" || command.status === "stopped"
      ? command.status
      : "failed";
  return {
    status,
    taskId: command.taskId,
    ...(command.description ? { description: command.description } : {}),
    ...(command.summary ? { summary: command.summary } : {}),
  };
}
