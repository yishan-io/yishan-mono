import { generateId } from "@shared/ids/generateId";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

/**
 * The terminal sessions the renderer shows, one tab each.
 *
 * The daemon is the source of truth: sessions are rebuilt from its listing on
 * start and reconnect, and its events add, update and remove them; nothing is
 * persisted here. `id` is the session's identity: it is the tab id, and it is
 * sent to the daemon as the tab id (the shell environment and agent hooks
 * report it back).
 */
export type TerminalSession = {
  id: string;
  workspaceId: string;
  /** The daemon's session id, once the daemon has started or reported it. */
  daemonSessionId?: string;
  paneId?: string;
  /** xterm's title; starts as the launch command or the directory name. */
  title: string;
  launchCommand?: string;
  agentKind?: string;
  /** Select the tab when it appears (a session the user just opened, or one started elsewhere). */
  reveal?: boolean;
};

export const DEFAULT_TERMINAL_TITLE = "Terminal";

export type OpenTerminalInput = {
  workspaceId: string;
  title?: string;
  launchCommand?: string;
  agentKind?: string;
};

export type TerminalSessionState = {
  sessions: Record<string, TerminalSession>;
  /** Sessions whose view is on screen in a focused window (notifications stay quiet for them). */
  viewedSessionIds: Record<string, true>;
  /** Opens a new session the daemon starts when its view mounts; returns its id. */
  open: (input: OpenTerminalInput) => string;
  /** Adds a session the daemon already runs (restore, or started elsewhere). */
  add: (session: TerminalSession) => void;
  update: (id: string, patch: Partial<Omit<TerminalSession, "id">>) => void;
  remove: (id: string) => void;
  /** Removes every session of these workspaces (they were closed). */
  removeWorkspaces: (workspaceIds: readonly string[]) => void;
  setViewed: (id: string, viewed: boolean) => void;
};

export const terminalSessionStore = create<TerminalSessionState>()(
  immer((set) => ({
    sessions: {},
    viewedSessionIds: {},
    open: (input) => {
      const id = generateId();
      set((state) => {
        state.sessions[id] = {
          id,
          workspaceId: input.workspaceId,
          title: input.title?.trim() || DEFAULT_TERMINAL_TITLE,
          launchCommand: input.launchCommand,
          agentKind: input.agentKind,
          reveal: true,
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
      });
    },
    removeWorkspaces: (workspaceIds) => {
      const closed = new Set(workspaceIds);
      set((state) => {
        for (const [id, session] of Object.entries(state.sessions)) {
          if (!closed.has(session.workspaceId)) continue;
          delete state.sessions[id];
          delete state.viewedSessionIds[id];
        }
      });
    },
    setViewed: (id, viewed) => {
      set((state) => {
        if (viewed) state.viewedSessionIds[id] = true;
        else delete state.viewedSessionIds[id];
      });
    },
  })),
);

/** The session the daemon knows by this id, if the renderer shows it. */
export function findSessionByDaemonId(daemonSessionId: string): TerminalSession | undefined {
  return Object.values(terminalSessionStore.getState().sessions).find(
    (session) => session.daemonSessionId === daemonSessionId,
  );
}
