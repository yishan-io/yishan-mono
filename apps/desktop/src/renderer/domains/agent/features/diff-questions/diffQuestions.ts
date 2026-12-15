import type { DiffQuestions } from "@renderer/app/contracts/diffQuestions";
import { diffQuestionStore } from "../../state/diffQuestionStore";
import { DiffQuestionPanel } from "./DiffQuestionPanel";

/** The agent Domain's questions about a diff: a side question to a chat of the workspace, or Look deeper. */
export const diffQuestions: DiffQuestions = {
  Panel: DiffQuestionPanel,
  ask: ({ diffKey }, quote) => diffQuestionStore.getState().startQuestion(diffKey, quote),
};
