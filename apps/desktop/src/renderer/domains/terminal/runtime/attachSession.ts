import { daemonClient } from "@renderer/transport/daemon";
import { stopSession } from "../mutations/terminalMutations";
import { terminalSessionStore } from "../state/terminalSessionStore";
import { reportTerminalAsyncError, sendTerminalSize } from "./geometry";
import { getTerminalRuntime } from "./registry";
import type { TerminalRuntimeEntry } from "./runtimeTypes";
import {
  type TerminalStreamHandlers,
  type TerminalSubscription,
  isSessionNotFoundError,
  subscribeTerminalOutput,
  writeTerminalInput,
} from "./sessionStream";

const RESET = "\u001bc";
const HISTORY_WRITE_CHUNK_BYTES = 64 * 1024;

const attachingByEntry = new WeakMap<TerminalRuntimeEntry, Promise<void>>();
const resyncingEntries = new WeakSet<TerminalRuntimeEntry>();

type AttachOptions = {
  /** Runs when the shell is gone. */
  onExit: () => void;
  /** Start a session when the daemon does not know one. */
  mayStart: boolean;
};

/**
 * Connects a terminal to its daemon session: shows the output so far, then what follows. Starts a
 * session when there is none, or when the daemon no longer knows it.
 */
export async function attachSession(entry: TerminalRuntimeEntry, options: AttachOptions): Promise<void> {
  // An attach can still be waiting for the connection when a reconnect asks for another.
  if (!entry.tabData.workspaceId || attachingByEntry.has(entry)) return;
  const attaching = attach(entry, options);
  attachingByEntry.set(entry, attaching);
  try {
    await attaching;
  } finally {
    attachingByEntry.delete(entry);
  }
}

/**
 * Starts again from the history when output came faster than it could be shown. Slowing the program
 * down instead would stall it while the window is hidden.
 */
async function resync(entry: TerminalRuntimeEntry, onExit: () => void): Promise<void> {
  if (resyncingEntries.has(entry)) return;
  resyncingEntries.add(entry);
  try {
    await attachingByEntry.get(entry)?.catch(() => undefined);
    const subscription = entry.outputSubscription;
    entry.outputSubscription = null;
    await subscription?.unsubscribe();
    if (getTerminalRuntime(entry.tabId) !== entry) return;
    await attachSession(entry, { onExit, mayStart: false });
  } catch (error) {
    // The connection is gone; reconnecting brings the history.
    reportTerminalAsyncError("resync terminal output", error);
  } finally {
    resyncingEntries.delete(entry);
  }
}

async function attach(entry: TerminalRuntimeEntry, { onExit, mayStart }: AttachOptions): Promise<void> {
  const { tabId } = entry;
  // A disposed (or disposed and recreated) terminal must not be touched any more.
  const isLive = () => getTerminalRuntime(tabId) === entry;
  entry.onOutputLost = () => void resync(entry, onExit);

  const knownId = entry.sessionId ?? terminalSessionStore.getState().sessions[tabId]?.daemonSessionId;
  let subscription = knownId ? await subscribe(entry, knownId, { isReplay: true, isLive, onExit }) : null;

  if (!subscription) {
    if (!mayStart) return;
    const { sessionId } = await startSession(entry);
    if (!isLive()) {
      // The tab closed meanwhile; nothing else knows this session, so it ends here.
      await stopSession(sessionId).catch(() => undefined);
      return;
    }
    bindSession(entry, sessionId);
    setInitialTitle(entry);
    subscription = await subscribe(entry, sessionId, { isReplay: false, isLive, onExit });
    const launchCommand = entry.tabData.launchCommand?.trim();
    if (subscription && launchCommand) {
      await writeTerminalInput({ sessionId, data: `${toLaunchInput(launchCommand, entry.tabData.agentKind)}\r` });
    }
  }

  if (!subscription) throw new Error("terminal session not found");
  if (!isLive()) {
    void subscription.unsubscribe();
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
    onLagged: () => {
      if (isLive()) entry.onOutputLost?.();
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

  entry.writeQueue.clear();
  // A reset that takes its turn, after what xterm is still writing.
  if (entry.hasShownOutput) entry.terminal.write(RESET);
  entry.hasShownOutput = true;
  if (history.byteLength === 0) return;

  // Programs ask the terminal questions in their output. Those in a replay were answered long ago;
  // answering again would type the answers into the shell.
  entry.isWritingHistory = isReplay;
  for (let offset = 0; offset < history.byteLength; offset += HISTORY_WRITE_CHUNK_BYTES) {
    entry.terminal.write(history.subarray(offset, offset + HISTORY_WRITE_CHUNK_BYTES));
  }

  if (isReplay) {
    entry.terminal.write("", () => {
      entry.isWritingHistory = false;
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

/** What a new session is called until the shell sets a title. */
function setInitialTitle(entry: TerminalRuntimeEntry): void {
  const { launchCommand, worktreePath } = entry.tabData;
  const directoryName = worktreePath?.split(/[\\/]/).filter(Boolean).at(-1);
  const title = launchCommand?.trim() || directoryName;
  if (title) terminalSessionStore.getState().update(entry.tabId, { title });
}

/** Agent tabs end with their agent; other commands keep the shell. */
function toLaunchInput(launchCommand: string, agentKind: string | undefined): string {
  return agentKind && !launchCommand.startsWith("exec ") ? `exec ${launchCommand}` : launchCommand;
}
