import { agentSessionStore, fetchAgentSessionFilePath, renameAgentSession } from "@renderer/domains/agent";
import { openBrowser } from "@renderer/domains/browser";
import { createNewWhiteboard, renameFileSession } from "@renderer/domains/files";
import { terminalSessionStore } from "@renderer/domains/terminal";

/** What the tab bar's "new tab" menu and rename gesture ask each Domain to do. */
export const paneTabCommands = {
  /** Opens a blank browser page in the workspace, or shows the one that is already blank. */
  openBrowser,
  /** Opens a new terminal session in the workspace (its tab appears and is selected). */
  openTerminal: (input: { workspaceId: string; title: string }): void => {
    terminalSessionStore.getState().open(input);
  },
  /** Opens an agent chat in the workspace, or reveals the one that already shows `sessionId`. */
  openAgentChat: (input: { workspaceId: string; cwd: string; title?: string; sessionId?: string }): void => {
    agentSessionStore.getState().open(input);
  },
  /** Renames an agent chat as the user (the daemon keeps the name). */
  renameAgentChat: (sessionId: string, title: string): void => {
    renameAgentSession(sessionId, title, { byUser: true });
  },
  createNewWhiteboard,
  /** Renames the file a file tab shows, on disk first; the tab follows. */
  renameFile: renameFileSession,
  fetchAgentSessionFilePath,
};
