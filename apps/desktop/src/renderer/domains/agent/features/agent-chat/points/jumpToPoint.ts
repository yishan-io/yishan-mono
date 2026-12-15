import { hasMessage, loadMessagesUntil } from "../../../runtime/olderMessages";
import { transcriptJumpStore } from "../../../state/transcriptJumpStore";

/**
 * Scrolls the chat to a point's message, first loading older history when the chat has not loaded
 * it. False when the message is not found.
 */
export async function jumpToMessage(sessionId: string, messageId: string): Promise<boolean> {
  if (!hasMessage(sessionId, messageId) && !(await loadMessagesUntil(sessionId, messageId))) return false;
  transcriptJumpStore.getState().requestJump(sessionId, messageId);
  return true;
}
