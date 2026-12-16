import type { SideQuestionQuote } from "@yishan-io/core/daemon/generated";
import { composerInboxStore } from "../../../state/composerInboxStore";
import { quoteToComposerText } from "./sideQuestions";

/**
 * Quotes text of the chat, or lines of a diff, into the chat's composer after what is typed, and focuses
 * the composer on the empty line below the quote. Nothing is sent: the person writes the question.
 */
export function askInChat(sessionId: string, quote: SideQuestionQuote): void {
  const inbox = composerInboxStore.getState();
  inbox.pushText(sessionId, quoteToComposerText(quote));
  inbox.requestFocus(sessionId);
}
