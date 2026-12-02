import type { TabKindDefinition } from "@renderer/app/contracts/tabs";
import { FileTabIcon } from "@renderer/ui/file/FileTabIcon";
import { DiffTabView } from "./features/diff-tab/DiffTabView";
import { diffSessionStore } from "./state/diffSessionStore";

function fileName(path: string): string {
  return path.replace(/\\/g, "/").split("/").pop() ?? path;
}

/** Diffs of workspace files, commits and branch comparisons, one tab per path; shares the workspace's preview slot. */
export const diffTabKind: TabKindDefinition = {
  kind: "diff",
  subscribe: (listener) => diffSessionStore.subscribe(listener),
  getSessions: () =>
    Object.values(diffSessionStore.getState().sessions).map((session) => ({
      key: session.key,
      workspaceId: session.workspaceId,
      title: `diff: ${fileName(session.path)}`,
      reveal: session.reveal,
      replaces: session.replaces,
      preview: session.preview,
    })),
  render: (key, shown) => <DiffTabView sessionKey={key} active={shown.active} />,
  // The title is "diff: <file name>"; the icon follows the file name.
  renderIcon: (tab) => <FileTabIcon path={tab.title.replace(/^diff: /, "")} />,
  onClose: (key) => diffSessionStore.getState().remove(key),
  onRevealed: (key) => diffSessionStore.getState().update(key, { reveal: false, replaces: undefined }),
  onPromote: (key) => diffSessionStore.getState().promote(key),
};
