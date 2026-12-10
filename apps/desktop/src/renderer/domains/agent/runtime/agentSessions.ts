import { i18n } from "@renderer/i18n";
import { showToast } from "@renderer/toast/toastStore";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { agentSessionStore } from "../state/agentSessionStore";
import { clearAgentStatus } from "../state/agentStatus";
import { getAgentChatBackend } from "./agentChatBackend";

/** The user closed the chat's tab: its session stops (a Pi process only when this window started it) and the chat ends. */
export function closeAgentSession(id: string): void {
  // stop reads the chat before its first await, so removing it right after is safe.
  void getAgentChatBackend(id)
    .stop(id)
    .catch(() => {});
  clearAgentStatus(id);
  agentSessionStore.getState().remove(id);
}

/**
 * The chat's workspace was closed: the daemon stops its session itself, so
 * the renderer only drops its hold (no stop call) and forgets the chat.
 */
export function releaseAgentSession(id: string): void {
  getAgentChatBackend(id).release(id);
  clearAgentStatus(id);
  agentSessionStore.getState().remove(id);
}

/** Starts again a chat whose session ended: the agent resumes it from its file. */
export async function continueAgentSession(id: string): Promise<void> {
  const session = agentSessionStore.getState().sessions[id];
  if (!session || session.status !== "ended") return;
  const backend = getAgentChatBackend(id);
  backend.reset(id);
  agentSessionStore.getState().update(id, { status: "live" });
  await backend.start(id);
}

/** Names a chat; the daemon keeps the name (it comes back in its session listing). */
export async function renameAgentSession(id: string, title: string, options: { byUser: boolean }): Promise<void> {
  const trimmed = title.trim();
  const session = agentSessionStore.getState().sessions[id];
  if (!trimmed || !session || session.title === trimmed) return;
  if (!options.byUser && session.userRenamed) return;
  agentSessionStore.getState().update(id, options.byUser ? { title: trimmed, userRenamed: true } : { title: trimmed });
  try {
    await getAgentChatBackend(id).rename(id, trimmed);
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

type OpenSubagentSessionInput = {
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
    ...(parent.agent === "claude" ? { agent: "claude" as const } : {}),
  });

  if (store.sessions[id]?.view === "subagent") store.update(id, { parentSessionId: parent.id });
  return id;
}

type OpenScheduledRunSessionInput = {
  sessionId: string;
  workspaceId: string;
  cwd: string;
  title: string;
};

/** Shows a scheduled job run's session read-only (in the scheduled job panel, not as a tab). */
export function openScheduledRunSession(input: OpenScheduledRunSessionInput): void {
  agentSessionStore.getState().open({ ...input, view: "scheduled" });
}

/** Resolves the transcript file path for one shown chat. Empty when no transcript exists yet. */
export async function fetchAgentSessionFilePath(sessionId: string): Promise<string> {
  const cwd = agentSessionStore.getState().sessions[sessionId]?.cwd;
  if (!cwd) return "";
  return await getAgentChatBackend(sessionId).fetchFilePath(sessionId, cwd);
}
