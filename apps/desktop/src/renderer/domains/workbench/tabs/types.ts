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

export type WorkbenchTabDataByKind = {
  /** Workspace files and diffs follow Domain sessions; the tab holds only placement and what the tab bar shows. */
  diff: Record<string, never>;
  file: Record<string, never>;
  media: Record<string, never>;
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
  /** Projection of the session: it has unsaved changes. */
  modified?: boolean;
  /** Projection of the session: the tab is its workspace's preview. */
  preview?: boolean;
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
      kind: "media";
      data: WorkbenchTabDataByKind["media"];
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

export type OpenTabInput = {
  workspaceId?: string;
  kind: "browser";
  url?: string;
  reuseExisting?: boolean;
};
