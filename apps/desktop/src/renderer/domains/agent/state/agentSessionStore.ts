import { generateId } from "@shared/ids/generateId";
import type { AgentSessionAgent } from "@yishan-io/core/daemon";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

/**
 * The agent chats the renderer shows, one tab each.
 *
 * `id` is the session id and the identity of everything about the chat: it
 * is the tab id, the key of the transcript data in `agentChatStore`, the key of
 * the runtime's session handle, and the tab id sent to the daemon. The daemon is
 * the source of truth for what runs: sessions are rebuilt from its listing on
 * start, and nothing is persisted here.
 */
export type AgentSession = {
  id: string;
  workspaceId: string;
  /** Working directory of the session. */
  cwd: string;
  title: string;
  /** The agent that runs the chat: the Yishan agent (default) or Claude Code. */
  agent?: AgentSessionAgent;
  /**
   * A full chat, the detail of a sub-agent's child session, or the read-only
   * session of a scheduled job run (shown in the scheduled job panel, never as a tab).
   */
  view: "full" | "subagent" | "scheduled";
  /** The chat that started the sub-agent (sub-agent views only). */
  parentSessionId?: string;
  /** `ended`: the daemon reported the session gone while the user kept the tab. */
  status: "live" | "ended";
  /** A chat that was never started: its first start creates the session instead of resuming one. */
  fresh?: boolean;
  /** The user named the chat, so the first prompt does not title it. */
  userRenamed?: boolean;
  /** Select the tab when it appears (a chat the user just opened, or one started elsewhere). */
  shouldSelect?: boolean;
  /** The chat's agent has only tools that read and search: it changes no file. Set when it opens. */
  readOnly?: boolean;
  /** Sent as the chat's first prompt once its session has started; cleared when sent. */
  initialPrompt?: string;
  /** Applied before the first prompt: the model and thinking level picked before the chat opened. */
  initialModel?: InitialModel;
  initialThinkingLevel?: string;
};

/** A model picked before its chat exists. */
export type InitialModel = { provider: string; id: string };

export const DEFAULT_AGENT_CHAT_TITLE = "Agent Chat";

export type OpenAgentSessionInput = {
  workspaceId: string;
  cwd: string;
  title?: string;
  /** An existing session to resume or follow; omitted for a new chat, which gets a new id. */
  sessionId?: string;
  view?: AgentSession["view"];
  parentSessionId?: string;
  /** The agent of a new chat; omitted for the Yishan agent. */
  agent?: AgentSessionAgent;
  /** A new chat that may only read. */
  readOnly?: boolean;
  /** A new chat's first prompt, sent once its session has started. */
  initialPrompt?: string;
  /** Applied before the first prompt. */
  initialModel?: InitialModel;
  initialThinkingLevel?: string;
};

export type AgentSessionState = {
  sessions: Record<string, AgentSession>;
  /** Sessions whose view is on screen in a focused window (notifications stay quiet for them). */
  viewedSessionIds: Record<string, true>;
  /** When each session was last on screen (ms since epoch), to find the chat the user used last. */
  lastViewedAt: Record<string, number>;
  /** Opens a chat (a session already shown is only revealed); returns its id. */
  open: (input: OpenAgentSessionInput) => string;
  /** Adds a session the daemon already runs (restore). */
  add: (session: AgentSession) => void;
  update: (id: string, patch: Partial<Omit<AgentSession, "id">>) => void;
  remove: (id: string) => void;
  setViewed: (id: string, viewed: boolean) => void;
};

export const agentSessionStore = create<AgentSessionState>()(
  immer((set, get) => ({
    sessions: {},
    viewedSessionIds: {},
    lastViewedAt: {},
    open: (input) => {
      const existing = input.sessionId ? get().sessions[input.sessionId] : undefined;
      if (existing) {
        set((state) => {
          const session = state.sessions[existing.id];
          if (session) session.shouldSelect = true;
        });
        return existing.id;
      }
      const id = input.sessionId?.trim() || generateId();
      set((state) => {
        state.sessions[id] = {
          id,
          workspaceId: input.workspaceId,
          cwd: input.cwd,
          title: input.title?.trim() || DEFAULT_AGENT_CHAT_TITLE,
          ...(input.agent === "claude" ? { agent: "claude" as const } : {}),
          ...(input.readOnly ? { readOnly: true } : {}),
          ...(input.initialPrompt ? { initialPrompt: input.initialPrompt } : {}),
          ...(input.initialModel ? { initialModel: input.initialModel } : {}),
          ...(input.initialThinkingLevel ? { initialThinkingLevel: input.initialThinkingLevel } : {}),
          view: input.view ?? "full",
          parentSessionId: input.parentSessionId,
          status: "live",
          fresh: input.sessionId ? undefined : true,
          shouldSelect: true,
        };
      });
      return id;
    },
    add: (session) => {
      set((state) => {
        state.sessions[session.id] = session;
      });
    },
    update: (id, patch) => {
      set((state) => {
        const session = state.sessions[id];
        if (session) Object.assign(session, patch);
      });
    },
    remove: (id) => {
      set((state) => {
        delete state.sessions[id];
        delete state.viewedSessionIds[id];
        delete state.lastViewedAt[id];
      });
    },
    setViewed: (id, viewed) => {
      set((state) => {
        // Leaving the screen is the last moment it was seen, as is coming onto it.
        if (state.sessions[id]) state.lastViewedAt[id] = Date.now();
        if (viewed) state.viewedSessionIds[id] = true;
        else delete state.viewedSessionIds[id];
      });
    },
  })),
);
