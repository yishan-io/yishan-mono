import { i18n } from "@renderer/i18n";
import { showToast } from "@renderer/toast/toastStore";
import { daemonClient } from "@renderer/transport/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { startAgentChatSession } from "./commands/agentChatCommands";
import { clearAgentStatusForSession } from "./commands/agentSessionLifecycle";
import { clearPiSessionHandle, releasePiSession, stopPiSession } from "./runtime/agentSessionRuntime";
import { agentSessionStore } from "./state/agentSessionStore";

/** The user closed the chat's tab: the Pi process stops (when this window started it) and the chat ends. */
export function closeAgentSession(id: string): void {
  // stopPiSession reads the chat before its first await, so removing it right after is safe.
  void stopPiSession(id).catch(() => {});
  clearAgentStatusForSession(id);
  agentSessionStore.getState().remove(id);
}

/**
 * The chat's workspace was closed: the daemon stops its Pi process itself, so
 * the renderer only drops its hold (no pi.stop) and forgets the chat.
 */
export function releaseAgentSession(id: string): void {
  releasePiSession(id);
  clearAgentStatusForSession(id);
  agentSessionStore.getState().remove(id);
}

/** Starts again a chat whose Pi process ended: Pi resumes the session from its file. */
export async function continueAgentSession(id: string): Promise<void> {
  const session = agentSessionStore.getState().sessions[id];
  if (!session || session.status !== "ended") return;
  clearPiSessionHandle(id);
  agentSessionStore.getState().update(id, { status: "live" });
  await startAgentChatSession(id);
}

/** Names a chat; the daemon keeps the name (it comes back in its session listing). */
export async function renameAgentSession(id: string, title: string, options: { byUser: boolean }): Promise<void> {
  const trimmed = title.trim();
  const session = agentSessionStore.getState().sessions[id];
  if (!trimmed || !session || session.title === trimmed) return;
  if (!options.byUser && session.userRenamed) return;
  agentSessionStore.getState().update(id, options.byUser ? { title: trimmed, userRenamed: true } : { title: trimmed });
  try {
    await daemonClient.call("pi.rename", { sessionId: id, title: trimmed });
  } catch (error) {
    // The local title still shows; only the daemon's copy (used after a restart) is behind.
    if (options.byUser) {
      showToast({
        severity: "error",
        title: i18n.t("agentChat.session.renameFailed"),
        message: getErrorMessage(error),
      });
    }
  }
}

export type OpenSubagentSessionInput = {
  parentSessionId: string;
  childSessionId: string;
  title: string;
};

/**
 * Shows a sub-agent's child session next to its parent chat as a read-only
 * view (a session already shown is only revealed). Returns the session id, or
 * undefined when the parent chat is gone.
 */
export function openSubagentSession(input: OpenSubagentSessionInput): string | undefined {
  const store = agentSessionStore.getState();
  const parent = store.sessions[input.parentSessionId];
  if (!parent) return undefined;
  const id = store.open({
    workspaceId: parent.workspaceId,
    cwd: parent.cwd,
    title: input.title,
    sessionId: input.childSessionId,
    view: "subagent",
    parentSessionId: parent.id,
  });

  if (store.sessions[id]?.view === "subagent") store.update(id, { parentSessionId: parent.id });
  return id;
}

/** Resolves the transcript file path for one shown chat. Empty when no transcript exists yet. */
export async function fetchAgentSessionFilePath(sessionId: string): Promise<string> {
  const cwd = agentSessionStore.getState().sessions[sessionId]?.cwd;
  if (!cwd) return "";
  const result = await daemonClient.call("pi.getSessionFile", { sessionId, cwd });
  return result.filePath;
}
