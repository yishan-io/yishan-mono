import type { TabKind } from "@renderer/app/contracts/tabs";
import { FileIcon } from "@renderer/ui/file/FileIcon";
import { diffSessionStore } from "../../state/diffSessionStore";
import { DiffTabView } from "./DiffTabView";

function fileName(path: string): string {
  return path.replace(/\\/g, "/").split("/").pop() ?? path;
}

/** Diffs of workspace files, commits and branch comparisons, one tab per path; shares the workspace's preview slot. */
export const diffTabKind: TabKind = {
  kind: "diff",
  subscribe: (listener) => diffSessionStore.subscribe(listener),
  getSessions: () =>
    Object.values(diffSessionStore.getState().sessions).map((session) => ({
      key: session.key,
      workspaceId: session.workspaceId,
      title: `diff: ${fileName(session.path)}`,
      shouldSelect: session.shouldSelect,
      replaces: session.replaces,
      isPreview: session.isPreview,
    })),
  render: (key, shown) => <DiffTabView sessionKey={key} active={shown.active} />,
  // The title is "diff: <file name>"; the icon follows the file name.
  renderIcon: (tab) => <FileIcon path={tab.title.replace(/^diff: /, "")} />,
  onClose: (key) => diffSessionStore.getState().remove(key),
  onRevealed: (key) => diffSessionStore.getState().update(key, { shouldSelect: false, replaces: undefined }),
  onPromote: (key) => diffSessionStore.getState().promote(key),
};
