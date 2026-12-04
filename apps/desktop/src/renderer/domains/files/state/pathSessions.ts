import type { FileEntryChange } from "../mutations/entryChanges";

/** A tab that shows one path of a workspace (a file, a diff). */
export type PathSession = {
  /** Also the tab id. */
  key: string;
  workspaceId: string;
  path: string;
  /** The workspace's preview slot: replaced by the next preview, promoted by editing, pinning or opening it for real. */
  isPreview: boolean;
  /** Select the tab when it appears. */
  shouldSelect: boolean;
  /** The session this one took over from (a replaced preview, or the file before a rename); its tab hands over its place. */
  replaces?: string;
};

export type PathSessionActions<S extends PathSession> = {
  promote: (key: string) => void;
  update: (key: string, patch: Partial<Omit<S, "key">>) => void;
  remove: (key: string) => void;
  removeWhere: (matches: (session: S) => boolean) => void;
  /**
   * Sessions at or under a moved entry take its new path (each new session
   * replaces its old one), and those at or under a deleted one close.
   */
  followEntry: (change: FileEntryChange) => void;
};

type Sessions<S> = Record<string, S>;

type PathSessionOptions<S> = {
  /** Applies a change to the store's sessions. */
  change: (apply: (sessions: Sessions<S>) => void) => void;
  keyOf: (workspaceId: string, path: string) => string;
  /** Whether the session shows the entry at its path as it is now (default: yes). */
  followsEntry?: (session: S) => boolean;
};

/** Normalizes a workspace-relative path. */
export function normalizePath(path: string): string {
  return path
    .trim()
    .replace(/\\/g, "/")
    .replace(/^(\.\/+)+/, "")
    .replace(/\/{2,}/g, "/")
    .replace(/^\/+|\/+$/g, "");
}

/** Whether `path` is `base` or inside it; both are normalized. */
export function isUnderPath(path: string, base: string): boolean {
  return path === base || path.startsWith(`${base}/`);
}

/** Removes the workspace's preview to make room for the next one; returns its key. */
export function takePreviewSlot<S extends PathSession>(sessions: Sessions<S>, workspaceId: string): string | undefined {
  const old = Object.values(sessions).find((session) => session.workspaceId === workspaceId && session.isPreview);
  if (old) delete sessions[old.key];
  return old?.key;
}

/** The actions every store of path sessions has. */
export function pathSessionActions<S extends PathSession>({
  change,
  keyOf,
  followsEntry = () => true,
}: PathSessionOptions<S>): PathSessionActions<S> {
  const removeWhere = (matches: (session: S) => boolean) =>
    change((sessions) => {
      for (const session of Object.values(sessions)) {
        if (matches(session)) delete sessions[session.key];
      }
    });

  return {
    promote: (key) =>
      change((sessions) => {
        const session = sessions[key];
        if (session) session.isPreview = false;
      }),
    update: (key, patch) =>
      change((sessions) => {
        const session = sessions[key];
        if (session) Object.assign(session, patch);
      }),
    remove: (key) =>
      change((sessions) => {
        delete sessions[key];
      }),
    removeWhere,
    followEntry: (entry) => {
      const from = normalizePath(entry.kind === "renamed" ? entry.fromPath : entry.path);
      if (!entry.workspaceId || !from) return;
      const isAffected = (session: S) =>
        session.workspaceId === entry.workspaceId && isUnderPath(session.path, from) && followsEntry(session);
      if (entry.kind === "deleted") {
        removeWhere(isAffected);
        return;
      }

      const to = normalizePath(entry.toPath);
      if (!to || to === from) return;
      change((sessions) => {
        for (const session of Object.values(sessions).filter(isAffected)) {
          const path = `${to}${session.path.slice(from.length)}`;
          const key = keyOf(entry.workspaceId, path);
          delete sessions[session.key];
          sessions[key] = { ...session, key, path, shouldSelect: false, replaces: session.key };
        }
      });
    },
  };
}
