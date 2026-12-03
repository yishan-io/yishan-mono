import { i18n } from "@renderer/i18n";
import { showToast } from "@renderer/toast/toastStore";
import { daemonClient } from "@renderer/transport/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { writeTerminalInput } from "../daemon/daemonTerminalClient";
import { terminalSessionStore } from "../state/terminalSessionStore";
import { endTerminalSession } from "../terminalSessionFlows";
import { attachSession } from "./attachSession";
import {
  shouldClearTerminalOutputShortcut,
  shouldReleaseCommandWForTabCloseShortcut,
  shouldReleaseWorkspaceNavigationShortcut,
} from "./terminalKeyboard";
import {
  ensureTerminalRuntime,
  getActiveTerminalRuntimes,
  getTerminalRuntime,
  reportTerminalAsyncError,
} from "./terminalRuntimeRegistry";
import type { TerminalRuntimeEntry, TerminalTabData } from "./terminalRuntimeRegistry";
import { formatTerminalCommandTitle, formatTerminalPathTitle } from "./terminalTitle";

// ─── Daemon Reconnect Handling ─────────────────────────────────────────────────

let daemonReconnectSeen = false;

daemonClient.subscribeConnectionStatus((status) => {
  if (status === "disconnected") {
    daemonReconnectSeen = true;
    return;
  }

  if (status !== "connected" || !daemonReconnectSeen) {
    return;
  }

  daemonReconnectSeen = false;
  reconnectAllTerminalSessions();
});

// ─── Public API ────────────────────────────────────────────────────────────────

/** The terminal of one tab, created and connected to its session the first time. */
export function openTerminal(tabId: string, tabData: TerminalTabData): TerminalRuntimeEntry {
  const existing = getTerminalRuntime(tabId);
  if (existing) return existing;

  const entry = ensureTerminalRuntime(tabId, tabData);
  setupKeyboardShortcuts(entry);
  setupInputForwarding(entry);
  entry.terminal.onTitleChange((title) => applyTitle(tabId, formatTerminalCommandTitle(title)));
  void connectSession(entry);
  return entry;
}

/** Test-only helper: clears module singleton state between unit tests. */
export function __resetTerminalSessionServiceForTests(): void {
  daemonReconnectSeen = false;
}

// ─── Internal Helpers ──────────────────────────────────────────────────────────

/** Connects every terminal again: the daemon may have restarted, and the streams ended with the connection. */
function reconnectAllTerminalSessions(): void {
  for (const entry of getActiveTerminalRuntimes()) {
    if (!terminalSessionStore.getState().sessions[entry.tabId]) continue;
    entry.outputSubscription?.stopListening();
    entry.outputSubscription = null;
    // The history is written again in full.
    entry.writeQueue.clear();
    entry.terminal.reset();
    void connectSession(entry);
  }
}

function setupKeyboardShortcuts(entry: TerminalRuntimeEntry): void {
  entry.terminal.attachCustomKeyEventHandler((event) => {
    if (shouldReleaseCommandWForTabCloseShortcut(event)) {
      return false;
    }

    if (shouldReleaseWorkspaceNavigationShortcut(event)) {
      return false;
    }

    if (shouldClearTerminalOutputShortcut(event)) {
      if (event.type === "keydown") {
        entry.terminal.clear();
      }
      return false;
    }

    if (!(event.shiftKey && event.key === "Enter")) {
      return true;
    }

    if (event.type !== "keydown") {
      return false;
    }

    if (!entry.sessionId) {
      return false;
    }

    entry.terminal.paste("\n");
    return false;
  });
}

function setupInputForwarding(entry: TerminalRuntimeEntry): void {
  entry.terminal.onData((data) => {
    const sessionId = entry.sessionId;
    if (!sessionId || entry.isReplaying) {
      return;
    }

    void writeTerminalInput({ sessionId, data }).catch((error) => {
      reportTerminalAsyncError("write terminal input", error);
    });
  });
}

async function connectSession(entry: TerminalRuntimeEntry): Promise<void> {
  const { tabId, tabData } = entry;
  try {
    // The shell is gone: the session ends, and its tab with it.
    await attachSession(entry, () => endTerminalSession(tabId));
  } catch (error) {
    reportTerminalAsyncError("connect terminal session", error);
    if (getTerminalRuntime(tabId) !== entry) return;
    showToast({ severity: "error", title: i18n.t("terminal.notice.createFailed"), message: getErrorMessage(error) });
    endTerminalSession(tabId);
    return;
  }

  if (tabData.launchCommand) applyTitle(tabId, formatTerminalCommandTitle(tabData.launchCommand));
  else applyTitle(tabId, formatTerminalPathTitle(tabData.worktreePath));
}

function applyTitle(tabId: string, title: string): void {
  if (title) terminalSessionStore.getState().update(tabId, { title });
}
