import {
  type PathSession,
  type PathSessionActions,
  pathSessionActions,
  takePreviewSlot,
} from "@renderer/domains/files";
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

/** One file of a multi-file diff. */
export type FileDiffEntry = {
  path: string;
  oldContent: string;
  newContent: string;
  changeKind: "added" | "modified" | "deleted" | "renamed";
  additions: number;
  deletions: number;
};

export type DiffSession = PathSession & {
  /** Where the content is read from when it is refreshed. */
  source: DiffSource;
  oldContent: string;
  newContent: string;
  /** Set for a multi-file diff. */
  files?: FileDiffEntry[];
};

export type OpenDiffSessionInput = {
  workspaceId: string;
  path: string;
  source: DiffSource;
  oldContent: string;
  newContent: string;
  files?: FileDiffEntry[];
  isPreview: boolean;
};

export type DiffSessionState = PathSessionActions<DiffSession> & {
  sessions: Record<string, DiffSession>;
  /**
   * Opens the session for a path, or reveals the one that exists (taking the
   * new content and source, and never turning a real tab back into a
   * preview). A new preview replaces the workspace's current diff preview.
   * Returns the session key.
   */
  open: (input: OpenDiffSessionInput) => string;
  /** Takes refreshed content from the repository. */
  setContent: (key: string, content: { oldContent: string; newContent: string }) => void;
};

export function diffSessionKey(workspaceId: string, path: string): string {
  return `diff:${workspaceId}:${path}`;
}

export function isMultiFileDiff(session: DiffSession): boolean {
  return Boolean(session.files?.length);
}

export const diffSessionStore = create<DiffSessionState>()(
  immer((set) => ({
    sessions: {},
    open: (input) => {
      const key = diffSessionKey(input.workspaceId, input.path);
      set((state) => {
        const existing = state.sessions[key];
        if (existing) {
          existing.shouldSelect = true;
          existing.source = input.source;
          existing.oldContent = input.oldContent;
          existing.newContent = input.newContent;
          existing.files = input.files;
          return;
        }
        const replaces = input.isPreview ? takePreviewSlot(state.sessions, input.workspaceId) : undefined;
        state.sessions[key] = {
          key,
          workspaceId: input.workspaceId,
          path: input.path,
          source: input.source,
          oldContent: input.oldContent,
          newContent: input.newContent,
          files: input.files,
          isPreview: input.isPreview,
          shouldSelect: true,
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
    ...pathSessionActions<DiffSession>({
      change: (apply) => set((state) => apply(state.sessions)),
      keyOf: diffSessionKey,
      // A commit keeps its own paths, and the path of a multi-file diff is a label.
      followsEntry: (session) => session.source.kind !== "commit" && !isMultiFileDiff(session),
    }),
  })),
);
