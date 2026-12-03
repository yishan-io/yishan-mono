import { daemonClient } from "@renderer/transport/daemon";
import {
  type TerminalStreamHandlers,
  type TerminalSubscription,
  isSessionNotFoundError,
  subscribeTerminalOutput,
  writeTerminalInput,
} from "../daemon/daemonTerminalClient";
import { stopSession } from "../mutations/terminalMutations";
import { terminalSessionStore } from "../state/terminalSessionStore";
import { sendTerminalSize } from "./terminalRuntimeGeometry";
import { type TerminalRuntimeEntry, getTerminalRuntime } from "./terminalRuntimeRegistry";

const HISTORY_WRITE_CHUNK_BYTES = 64 * 1024;

const attachingEntries = new WeakSet<TerminalRuntimeEntry>();

/**
 * Connects a terminal to its daemon session: shows the output so far, then what follows. Starts a
 * session when there is none, or when the daemon no longer knows it. `onExit` runs when the shell is gone.
 */
export async function attachSession(entry: TerminalRuntimeEntry, onExit: () => void): Promise<void> {
  // An attach can still be waiting for the connection when a reconnect asks for another.
  if (!entry.tabData.workspaceId || attachingEntries.has(entry)) return;
  attachingEntries.add(entry);
  try {
    await attach(entry, onExit);
  } finally {
    attachingEntries.delete(entry);
  }
}

async function attach(entry: TerminalRuntimeEntry, onExit: () => void): Promise<void> {
  const { tabId } = entry;
  // A disposed (or disposed and recreated) terminal must not be touched any more.
  const isLive = () => getTerminalRuntime(tabId) === entry;

  const knownId = entry.sessionId ?? terminalSessionStore.getState().sessions[tabId]?.daemonSessionId;
  let subscription = knownId ? await subscribe(entry, knownId, { isReplay: true, isLive, onExit }) : null;

  if (!subscription) {
    const { sessionId } = await startSession(entry);
    if (!isLive()) {
      // The tab closed meanwhile; nothing else knows this session, so it ends here.
      await stopSession(sessionId).catch(() => undefined);
      return;
    }
    bindSession(entry, sessionId);
    subscription = await subscribe(entry, sessionId, { isReplay: false, isLive, onExit });
    const launchCommand = entry.tabData.launchCommand?.trim();
    if (subscription && launchCommand) {
      await writeTerminalInput({ sessionId, data: `${toLaunchInput(launchCommand, entry.tabData.agentKind)}\r` });
    }
  }

  if (!subscription) throw new Error("terminal session not found");
  if (!isLive()) {
    subscription.unsubscribe();
    return;
  }
  entry.outputSubscription = subscription;
  sendTerminalSize(entry);
}

/** Subscribes to one session; null when the daemon does not know it. */
async function subscribe(
  entry: TerminalRuntimeEntry,
  sessionId: string,
  { isReplay, isLive, onExit }: { isReplay: boolean; isLive: () => boolean; onExit: () => void },
): Promise<TerminalSubscription | null> {
  const handlers: TerminalStreamHandlers = {
    onHistory: (history) => {
      if (!isLive()) return;
      bindSession(entry, sessionId);
      writeHistory(entry, history, isReplay);
    },
    onOutput: (chunk) => {
      if (isLive()) entry.writeQueue.enqueue(chunk);
    },
    onExit: () => {
      if (isLive()) onExit();
    },
  };
  try {
    return await subscribeTerminalOutput(sessionId, handlers);
  } catch (error) {
    if (isSessionNotFoundError(error)) return null;
    throw error;
  }
}

function writeHistory(entry: TerminalRuntimeEntry, history: Uint8Array, isReplay: boolean): void {
  try {
    entry.fitAddon.fit();
  } catch {
    // Not laid out yet; attaching the view fits it.
  }

  if (history.byteLength === 0) return;

  // Programs ask the terminal questions in their output. Those in a replay were answered long ago;
  // answering again would type the answers into the shell.
  entry.isReplaying = isReplay;
  for (let offset = 0; offset < history.byteLength; offset += HISTORY_WRITE_CHUNK_BYTES) {
    entry.terminal.write(history.subarray(offset, offset + HISTORY_WRITE_CHUNK_BYTES));
  }

  if (isReplay) {
    entry.terminal.write("", () => {
      entry.isReplaying = false;
    });
  }
}

function startSession(entry: TerminalRuntimeEntry): Promise<{ sessionId: string }> {
  const { workspaceId, paneId } = entry.tabData;
  return daemonClient.call("terminal.start", {
    workspaceId,
    command: "",
    tabId: entry.tabId,
    paneId: paneId?.trim() || `pane-${entry.tabId}`,
  });
}

function bindSession(entry: TerminalRuntimeEntry, sessionId: string): void {
  entry.sessionId = sessionId;
  terminalSessionStore.getState().update(entry.tabId, { daemonSessionId: sessionId });
}

/** Agent tabs end with their agent; other commands keep the shell. */
function toLaunchInput(launchCommand: string, agentKind: string | undefined): string {
  return agentKind && !launchCommand.startsWith("exec ") ? `exec ${launchCommand}` : launchCommand;
}
