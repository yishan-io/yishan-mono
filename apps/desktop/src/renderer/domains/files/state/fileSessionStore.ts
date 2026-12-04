import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import {
  type PathSession,
  type PathSessionActions,
  normalizePath,
  pathSessionActions,
  takePreviewSlot,
} from "./pathSessions";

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
export type FileSession = PathSession & {
  view: "file" | "media";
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
  isPreview: boolean;
  /** Content already read; used only when the session is new. */
  content?: string;
  unsupported?: FileSession["unsupported"];
  isIgnored?: boolean;
};

export type FileSessionState = PathSessionActions<FileSession> & {
  sessions: Record<string, FileSession>;
  /**
   * Opens the session for a file, or reveals the one that exists. A new preview
   * replaces the workspace's current preview session; opening for real promotes
   * an existing preview. Returns the session key.
   */
  open: (input: OpenFileSessionInput) => string;
  /** Edits the content; a real change promotes a preview. */
  setContent: (key: string, content: string) => void;
  /** `content` is what is on disk now; the session may have been edited since. */
  markSaved: (key: string, content: string) => void;
  /** Takes disk state into the session; a modified session keeps its edits. */
  applyDisk: (key: string, disk: { content: string; deleted: boolean }) => void;
  setUnsupported: (key: string, unsupported: FileSession["unsupported"]) => void;
};

export function fileSessionKey(workspaceId: string, path: string): string {
  return `file:${workspaceId}:${normalizePath(path)}`;
}

/** Whether the session has edits not on disk. */
export function isFileSessionModified(session: FileSession): boolean {
  return session.view === "file" && session.content !== session.savedContent;
}

export const fileSessionStore = create<FileSessionState>()(
  immer((set) => ({
    sessions: {},
    open: (input) => {
      const path = normalizePath(input.path);
      const key = fileSessionKey(input.workspaceId, path);
      set((state) => {
        const existing = state.sessions[key];
        if (existing) {
          existing.shouldSelect = true;
          // Never demote a real tab back to a preview.
          if (!input.isPreview) existing.isPreview = false;
          return;
        }
        const replaces = input.isPreview ? takePreviewSlot(state.sessions, input.workspaceId) : undefined;
        const content = input.content ?? "";
        state.sessions[key] = {
          key,
          workspaceId: input.workspaceId,
          path,
          view: input.view,
          isPreview: input.isPreview,
          shouldSelect: true,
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
        if (content !== session.savedContent) session.isPreview = false;
      });
    },
    markSaved: (key, content) => {
      set((state) => {
        const session = state.sessions[key];
        if (!session) return;
        session.savedContent = content;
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
    ...pathSessionActions<FileSession>({
      change: (apply) => set((state) => apply(state.sessions)),
      keyOf: fileSessionKey,
    }),
  })),
);
