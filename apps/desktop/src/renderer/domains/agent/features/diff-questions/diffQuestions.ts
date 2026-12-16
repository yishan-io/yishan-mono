import type { DiffQuestions } from "@renderer/app/contracts/diffQuestions";
import { getWorkspace } from "@renderer/domains/workspace";
import { showAgentChat } from "../../attachToAgentChat";
import { diffQuestionStore } from "../../state/diffQuestionStore";
import { askInChat } from "../agent-chat/side-questions/askInChat";
import { DiffQuestionPanel } from "./DiffQuestionPanel";

/** The agent Domain's questions about a diff: a side question to a chat of the workspace, or Look deeper. */
export const diffQuestions: DiffQuestions = {
  Panel: DiffQuestionPanel,
  ask: ({ diffKey }, quote) => diffQuestionStore.getState().startQuestion(diffKey, quote),
  askInChat: ({ diffKey, workspaceId }, quote) => {
    const cwd = getWorkspace(workspaceId)?.localPath;
    if (!cwd) return;
    // The chat the diff's side questions go to: the one chosen in its panel, else the workspace's chat.
    const sessionId = diffQuestionStore.getState().panels[diffKey]?.chosenSessionId;
    askInChat(showAgentChat({ workspaceId, cwd, sessionId }), quote);
  },
};
