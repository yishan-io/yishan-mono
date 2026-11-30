import type { DesktopAgentKind } from "@renderer/domains/agent";

export type TabStoreStateSlice = {
  tabs: WorkbenchTab[];
  selectedTabId: string;
  selectedTabIdByWorkspaceId: Record<string, string>;
};

/**
 * Workbench Tab types (desktop6-adjust.md W1 task 8).
 *
 * Split from `features/workbench/types.ts` so the generic types file no
 * longer owns tab presentation vocabulary. These are Workbench-owned
 * presentation types; resource identifiers live in tab descriptors but the
 * tabs do not own another module's mutable state.
 */

export type DiffFileChangeKind = "added" | "modified" | "deleted" | "renamed";

export type DiffTabSource =
  | { kind: "workspace" }
  | { kind: "commit"; commitHash: string }
  | { kind: "branch"; targetBranch: string };

export type FileDiffEntry = {
  path: string;
  oldContent: string;
  newContent: string;
  changeKind: DiffFileChangeKind;
  additions: number;
  deletions: number;
};

export type WorkbenchTabDataByKind = {
  diff: {
    path: string;
    source?: DiffTabSource;
    isTemporary: boolean;
  };
  file: {
    path: string;
    isDirty: boolean;
    isTemporary: boolean;
  };
  image: { path: string; dataUrl: string; isTemporary: boolean };
  video: { path: string; dataUrl: string; isTemporary: boolean };
  audio: { path: string; dataUrl: string; isTemporary: boolean };
  terminal: {
    /** Projection of the terminal session (app/workbench/tabSessionSync); the session holds the rest. */
    title: string;
    agentKind?: DesktopAgentKind;
  };
  browser: {
    url: string;
    faviconUrl?: string;
  };
  /** Agent chats and sub-agent views follow Domain sessions; the tab holds only placement and the title. */
  "agent-chat": Record<string, never>;
  "agent-subagent": Record<string, never>;
};

export type WorkbenchTabBase = {
  id: string;
  workspaceId: string;
  title: string;
  pinned: boolean;
};

export type WorkbenchTab =
  | (WorkbenchTabBase & {
      kind: "diff";
      data: WorkbenchTabDataByKind["diff"];
    })
  | (WorkbenchTabBase & {
      kind: "file";
      data: WorkbenchTabDataByKind["file"];
    })
  | (WorkbenchTabBase & {
      kind: "image";
      data: WorkbenchTabDataByKind["image"];
    })
  | (WorkbenchTabBase & {
      kind: "video";
      data: WorkbenchTabDataByKind["video"];
    })
  | (WorkbenchTabBase & {
      kind: "audio";
      data: WorkbenchTabDataByKind["audio"];
    })
  | (WorkbenchTabBase & {
      kind: "terminal";
      data: WorkbenchTabDataByKind["terminal"];
    })
  | (WorkbenchTabBase & {
      kind: "browser";
      data: WorkbenchTabDataByKind["browser"];
    })
  | (WorkbenchTabBase & {
      kind: "agent-chat";
      data: WorkbenchTabDataByKind["agent-chat"];
    })
  | (WorkbenchTabBase & {
      kind: "agent-subagent";
      data: WorkbenchTabDataByKind["agent-subagent"];
    });

export type OpenTabInput =
  | {
      workspaceId?: string;
      kind: "diff";
      path: string;
      changeKind: DiffFileChangeKind;
      additions: number;
      deletions: number;
      oldContent?: string;
      newContent?: string;
      diffSource?: DiffTabSource;
      temporary?: boolean;
      files?: FileDiffEntry[];
    }
  | {
      workspaceId?: string;
      kind: "file";
      path: string;
      content?: string;
      temporary?: boolean;
      isUnsupported?: boolean;
      unsupportedReason?: "type" | "size";
      /** When true, diff gutter decorations will be suppressed for this file. */
      isIgnored?: boolean;
    }
  | {
      workspaceId?: string;
      kind: "image";
      path: string;
      dataUrl: string;
      temporary?: boolean;
    }
  | {
      workspaceId?: string;
      kind: "video";
      path: string;
      dataUrl: string;
      temporary?: boolean;
    }
  | {
      workspaceId?: string;
      kind: "audio";
      path: string;
      dataUrl: string;
      temporary?: boolean;
    }
  | {
      workspaceId?: string;
      kind: "browser";
      url?: string;
      reuseExisting?: boolean;
    };
