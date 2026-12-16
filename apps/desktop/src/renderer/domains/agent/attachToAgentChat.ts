import type { AgentChatAttachment, AttachToAgentChatInput } from "@renderer/app/contracts/agentChat";
import type { ComposerAttachment } from "@renderer/ui/agent/AttachmentBlock";
import { generateId } from "@shared/ids/generateId";
import { type AgentSession, agentSessionStore } from "./state/agentSessionStore";
import { composerInboxStore } from "./state/composerInboxStore";

type ChatChoice = {
  sessions: Record<string, AgentSession>;
  viewedSessionIds: Record<string, true>;
  lastViewedAt: Record<string, number>;
};

/**
 * The chat of the workspace that should take an attachment: one on screen,
 * else the one seen last, else the newest. Only live, full chats count.
 * Undefined when the workspace has none.
 */
export function pickAgentChat(choice: ChatChoice, workspaceId: string): AgentSession | undefined {
  const chats = Object.values(choice.sessions).filter(
    (session) => session.workspaceId === workspaceId && isLiveChat(session),
  );
  const seen = (session: AgentSession) => choice.lastViewedAt[session.id] ?? Number.NEGATIVE_INFINITY;
  const rank = (session: AgentSession) => (choice.viewedSessionIds[session.id] ? 1 : 0);
  // Ties keep the later chat: sessions are listed in the order they were opened.
  return chats.reduce<AgentSession | undefined>((best, session) => {
    if (!best) return session;
    if (rank(session) !== rank(best)) return rank(session) > rank(best) ? session : best;
    return seen(session) >= seen(best) ? session : best;
  }, undefined);
}

/**
 * Puts attachments into the composer of the workspace's chat (see
 * `pickAgentChat`), opening a chat when there is none, and shows the chat
 * unless it is already on screen. Returns the chat's session id.
 */
export function attachToAgentChat(input: AttachToAgentChatInput): string {
  const sessionId = showAgentChat(input);
  composerInboxStore.getState().push(sessionId, input.attachments.map(toComposerAttachment));
  return sessionId;
}

export type ShowAgentChatInput = {
  workspaceId: string;
  /** Working directory for a chat that has to be opened. */
  cwd: string;
  /** The chat to prefer, when it is open; otherwise the workspace's chat is picked. */
  sessionId?: string;
};

/**
 * The chat that should take something from outside its composer: the preferred
 * one while it is live, else the workspace's chat (see `pickAgentChat`), else a
 * new chat. Shows it unless it is already on screen; returns its session id.
 */
export function showAgentChat(input: ShowAgentChatInput): string {
  const sessions = agentSessionStore.getState();
  const preferred = input.sessionId ? sessions.sessions[input.sessionId] : undefined;
  const target = preferred && isLiveChat(preferred) ? preferred : pickAgentChat(sessions, input.workspaceId);
  return target
    ? revealChat(target, sessions.viewedSessionIds[target.id] === true)
    : sessions.open({ workspaceId: input.workspaceId, cwd: input.cwd });
}

/** Selects the chat's tab unless the chat is on screen already. */
function revealChat(chat: AgentSession, onScreen: boolean): string {
  if (!onScreen)
    agentSessionStore.getState().open({ workspaceId: chat.workspaceId, cwd: chat.cwd, sessionId: chat.id });
  return chat.id;
}

/** Whether a session is a full chat that still runs. */
export function isLiveChat(session: AgentSession): boolean {
  return session.view === "full" && session.status === "live";
}

function toComposerAttachment(attachment: AgentChatAttachment): ComposerAttachment {
  if (attachment.kind === "text") {
    const lineCount = attachment.content.split("\n").filter((line) => line.trim()).length;
    return { kind: "paste", id: generateId(), content: attachment.content, lineCount };
  }
  return { ...attachment, id: generateId() };
}
