import type { FileDiffEntry } from "@renderer/domains/files";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

/**
 * The diffs the renderer shows, one tab each.
 *
 * One session per workspace and path: `key` is `diff:<workspaceId>:<path>` and
 * it is the tab id. A multi-file diff is a session whose `path` is its
 * "N files changed" label and whose `files` hold the entries. The contents
 * live here; the git subscription keeps them in step with the repository.
 * Nothing is persisted.
 */
export type DiffSource =
  | { kind: "workspace" }
  | { kind: "commit"; commitHash: string }
  | { kind: "branch"; targetBranch: string };

export type DiffSession = {
  key: string;
  workspaceId: string;
  path: string;
  /** Where the content is read from when it is refreshed; fixed when the session is created. */
  source: DiffSource;
  oldContent: string;
  newContent: string;
  /** Set for a multi-file diff. */
  files?: FileDiffEntry[];
  /** The workspace's preview slot: replaced by the next preview, promoted by pinning or double click. */
  preview: boolean;
  /** Select the tab when it appears. */
  reveal: boolean;
  /** The session this one took over from (a replaced preview, or the file before a rename); its tab hands over its place. */
  replaces?: string;
};

export type OpenDiffSessionInput = {
  workspaceId: string;
  path: string;
  source: DiffSource;
  oldContent: string;
  newContent: string;
  files?: FileDiffEntry[];
  preview: boolean;
};

export type DiffSessionState = {
  sessions: Record<string, DiffSession>;
  /**
   * Opens the session for a path, or reveals the one that exists (taking the
   * new content, keeping its source and never turning a real tab back into a
   * preview). A new preview replaces the workspace's current diff preview.
   * Returns the session key.
   */
  open: (input: OpenDiffSessionInput) => string;
  /** Takes refreshed content from the repository. */
  setContent: (key: string, content: { oldContent: string; newContent: string }) => void;
  promote: (key: string) => void;
  /** Re-keys every session at or under `fromPath` to the renamed path; each new session replaces its old one. */
  renamePath: (workspaceId: string, fromPath: string, toPath: string) => void;
  update: (key: string, patch: Partial<Omit<DiffSession, "key">>) => void;
  remove: (key: string) => void;
  /** Removes the sessions of the file at `path` (or, for a directory, under it). */
  removeUnderPath: (workspaceId: string, path: string, isDirectory: boolean) => void;
  removeWorkspace: (workspaceId: string) => void;
};

export function diffSessionKey(workspaceId: string, path: string): string {
  return `diff:${workspaceId}:${path}`;
}

function trimSlashes(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "");
}

export const diffSessionStore = create<DiffSessionState>()(
  immer((set) => ({
    sessions: {},
    open: (input) => {
      const key = diffSessionKey(input.workspaceId, input.path);
      set((state) => {
        const existing = state.sessions[key];
        if (existing) {
          existing.reveal = true;
          existing.oldContent = input.oldContent;
          existing.newContent = input.newContent;
          existing.files = input.files;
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
        state.sessions[key] = {
          key,
          workspaceId: input.workspaceId,
          path: input.path,
          source: input.source,
          oldContent: input.oldContent,
          newContent: input.newContent,
          files: input.files,
          preview: input.preview,
          reveal: true,
          replaces,
        };
      });
      return key;
    },
    setContent: (key, content) => {
      set((state) => {
        const session = state.sessions[key];
        if (!session) return;
        if (session.oldContent !== content.oldContent) session.oldContent = content.oldContent;
        if (session.newContent !== content.newContent) session.newContent = content.newContent;
      });
    },
    promote: (key) => {
      set((state) => {
        const session = state.sessions[key];
        if (session) session.preview = false;
      });
    },
    renamePath: (workspaceId, fromPath, toPath) => {
      if (!workspaceId || !fromPath || !toPath || fromPath === toPath) return;
      set((state) => {
        for (const session of Object.values(state.sessions)) {
          if (session.workspaceId !== workspaceId) continue;
          const isSame = session.path === fromPath;
          if (!isSame && !session.path.startsWith(`${fromPath}/`)) continue;
          const nextPath = `${toPath}${session.path.slice(fromPath.length)}`;
          const nextKey = diffSessionKey(workspaceId, nextPath);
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
      const base = trimSlashes(path);
      set((state) => {
        for (const session of Object.values(state.sessions)) {
          if (session.workspaceId !== workspaceId) continue;
          const sessionPath = trimSlashes(session.path);
          if (sessionPath === base || (isDirectory && sessionPath.startsWith(`${base}/`))) {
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
