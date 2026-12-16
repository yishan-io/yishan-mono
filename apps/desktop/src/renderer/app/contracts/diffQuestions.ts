import type { SideQuestionQuote } from "@yishan-io/core/daemon/generated";
import { type ComponentType, createContext, useContext } from "react";

/** A diff tab, as the questions about it know it. */
export type DiffQuestionTarget = {
  /** The diff tab's session key. */
  diffKey: string;
  workspaceId: string;
};

/**
 * Lets the diff view ask about lines it shows: a question goes to a chat of
 * the workspace as a side question, and its answer shows in a panel beside the
 * diff; or the lines are quoted into that chat's composer. App provides the agent Domain's implementation.
 */
export type DiffQuestions = {
  /** The panel at the right of a diff; nothing while it is closed. Its parent must be a size container. */
  Panel: ComponentType<DiffQuestionTarget>;
  /** Opens the diff's panel with a new question about the quoted lines. */
  ask: (target: DiffQuestionTarget, quote: SideQuestionQuote) => void;
  /** Quotes the lines into the composer of the chat the diff asks, and shows that chat. Nothing is sent. */
  askInChat: (target: DiffQuestionTarget, quote: SideQuestionQuote) => void;
};

export const DiffQuestionsContext = createContext<DiffQuestions | null>(null);

/** The diff questions App provides; null without a provider, when the diff offers no Ask. */
export function useDiffQuestions(): DiffQuestions | null {
  return useContext(DiffQuestionsContext);
}
