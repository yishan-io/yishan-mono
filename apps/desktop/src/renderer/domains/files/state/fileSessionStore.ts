import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

/**
 * The workspace files the renderer shows, one tab each.
 *
 * One session per file: `key` is `workspaceId` plus the normalized
 * workspace-relative path, and it is the tab id. A file with a media extension
 * is shown by its player (`view: "media"`); every other file is shown by the
 * editor (`view: "file"`). Content, saved content, "deleted" and "unsupported"
 * live here, so "modified" is derived (content differs from saved) and has no
 * other source. Nothing is persisted.
 */
export type FileSession = {
  key: string;
  workspaceId: string;
  /** Normalized, workspace-relative. */
  path: string;
  view: "file" | "media";
  /** The workspace's preview slot: replaced by the next preview, promoted by editing, pinning or opening it for real. */
  preview: boolean;
  /** Select the tab when it appears. */
  reveal: boolean;
  /** The session this one took over from (a replaced preview, or the file before a rename); its tab hands over its place. */
  replaces?: string;
  /** Disk content has been read (or seeded). */
  isLoaded: boolean;
  content: string;
  savedContent: string;
  isDeleted: boolean;
  /** The editor cannot show the file: its type, or its size. */
  unsupported?: "type" | "size";
  isIgnored: boolean;
};

export type OpenFileSessionInput = {
  workspaceId: string;
  path: string;
  view: FileSession["view"];
  preview: boolean;
  /** Content already read; used only when the session is new. */
  content?: string;
  unsupported?: FileSession["unsupported"];
  isIgnored?: boolean;
};

export type FileSessionState = {
  sessions: Record<string, FileSession>;
  /**
   * Opens the session for a file, or reveals the one that exists. A new preview
   * replaces the workspace's current preview session; opening for real promotes
   * an existing preview. Returns the session key.
   */
  open: (input: OpenFileSessionInput) => string;
  /** Edits the content; a real change promotes a preview. */
  setContent: (key: string, content: string) => void;
  markSaved: (key: string) => void;
  /** Takes disk state into the session; a modified session keeps its edits. */
  applyDisk: (key: string, disk: { content: string; deleted: boolean }) => void;
  setUnsupported: (key: string, unsupported: FileSession["unsupported"]) => void;
  promote: (key: string) => void;
  /** Re-keys every session at or under `fromPath` to the renamed path; each new session replaces its old one. */
  renamePath: (workspaceId: string, fromPath: string, toPath: string) => void;
  update: (key: string, patch: Partial<Omit<FileSession, "key">>) => void;
  remove: (key: string) => void;
  /** Removes the sessions of the file at `path` (or, for a directory, under it). */
  removeUnderPath: (workspaceId: string, path: string, isDirectory: boolean) => void;
  removeWorkspace: (workspaceId: string) => void;
};

/** Normalizes a workspace-relative path for use in a session key. */
export function normalizeSessionPath(path: string): string {
  return path
    .trim()
    .replace(/\\/g, "/")
    .replace(/^(\.\/+)+/, "")
    .replace(/\/{2,}/g, "/")
    .replace(/^\/+|\/+$/g, "");
}

export function fileSessionKey(workspaceId: string, path: string): string {
  return `file:${workspaceId}:${normalizeSessionPath(path)}`;
}

/** Whether the session has edits not on disk. */
export function isFileSessionModified(session: FileSession): boolean {
  return session.view === "file" && session.content !== session.savedContent;
}

function isUnderPath(path: string, base: string, isDirectory: boolean): boolean {
  return path === base || (isDirectory && path.startsWith(`${base}/`));
}

export const fileSessionStore = create<FileSessionState>()(
  immer((set) => ({
    sessions: {},
    open: (input) => {
      const path = normalizeSessionPath(input.path);
      const key = fileSessionKey(input.workspaceId, path);
      set((state) => {
        const existing = state.sessions[key];
        if (existing) {
          existing.reveal = true;
          // Never demote a real tab back to a preview.
          if (!input.preview) existing.preview = false;
          return;
        }
        let replaces: string | undefined;
        if (input.preview) {
          const old = Object.values(state.sessions).find(
            (session) => session.workspaceId === input.workspaceId && session.preview,
          );
          if (old) {
            replaces = old.key;
            delete state.sessions[old.key];
          }
        }
        const content = input.content ?? "";
        state.sessions[key] = {
          key,
          workspaceId: input.workspaceId,
          path,
          view: input.view,
          preview: input.preview,
          reveal: true,
          replaces,
          isLoaded: input.content !== undefined || input.view === "media" || input.unsupported === "type",
          content,
          savedContent: content,
          isDeleted: false,
          unsupported: input.unsupported,
          isIgnored: input.isIgnored ?? false,
        };
      });
      return key;
    },
    setContent: (key, content) => {
      set((state) => {
        const session = state.sessions[key];
        if (!session) return;
        session.content = content;
        session.isDeleted = false;
        if (content !== session.savedContent) session.preview = false;
      });
    },
    markSaved: (key) => {
      set((state) => {
        const session = state.sessions[key];
        if (!session) return;
        session.savedContent = session.content;
        session.isDeleted = false;
      });
    },
    applyDisk: (key, disk) => {
      set((state) => {
        const session = state.sessions[key];
        if (!session) return;
        // Never clobber unsaved edits with disk state.
        if (session.isLoaded && session.content !== session.savedContent) return;
        const next = disk.deleted ? "" : disk.content;
        session.isLoaded = true;
        session.isDeleted = disk.deleted;
        session.content = next;
        session.savedContent = next;
      });
    },
    setUnsupported: (key, unsupported) => {
      set((state) => {
        const session = state.sessions[key];
        if (!session) return;
        session.unsupported = unsupported;
        session.isLoaded = true;
        session.content = "";
        session.savedContent = "";
      });
    },
    promote: (key) => {
      set((state) => {
        const session = state.sessions[key];
        if (session) session.preview = false;
      });
    },
    renamePath: (workspaceId, fromPath, toPath) => {
      const from = normalizeSessionPath(fromPath);
      const to = normalizeSessionPath(toPath);
      if (!workspaceId || !from || !to || from === to) return;
      set((state) => {
        for (const session of Object.values(state.sessions)) {
          if (session.workspaceId !== workspaceId || !isUnderPath(session.path, from, true)) continue;
          const nextPath = `${to}${session.path.slice(from.length)}`;
          const nextKey = fileSessionKey(workspaceId, nextPath);
          delete state.sessions[session.key];
          state.sessions[nextKey] = { ...session, key: nextKey, path: nextPath, reveal: false, replaces: session.key };
        }
      });
    },
    update: (key, patch) => {
      set((state) => {
        const session = state.sessions[key];
        if (session) Object.assign(session, patch);
      });
    },
    remove: (key) => {
      set((state) => {
        delete state.sessions[key];
      });
    },
    removeUnderPath: (workspaceId, path, isDirectory) => {
      const base = normalizeSessionPath(path);
      set((state) => {
        for (const session of Object.values(state.sessions)) {
          if (session.workspaceId === workspaceId && isUnderPath(session.path, base, isDirectory)) {
            delete state.sessions[session.key];
          }
        }
      });
    },
    removeWorkspace: (workspaceId) => {
      set((state) => {
        for (const session of Object.values(state.sessions)) {
          if (session.workspaceId === workspaceId) delete state.sessions[session.key];
        }
      });
    },
  })),
);
