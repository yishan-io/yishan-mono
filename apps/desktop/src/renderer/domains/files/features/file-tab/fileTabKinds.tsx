import type { TabKind } from "@renderer/app/contracts/tabs";
import { FileIcon } from "@renderer/ui/file/FileIcon";
import { type FileSession, fileSessionStore, isFileSessionModified } from "../../state/fileSessionStore";
import { FileTabView } from "./FileTabView";

function sessionTabKind(kind: string, view: FileSession["view"]): TabKind {
  return {
    kind,
    subscribe: (listener) => fileSessionStore.subscribe(listener),
    getSessions: () =>
      Object.values(fileSessionStore.getState().sessions)
        .filter((session) => session.view === view)
        .map((session) => ({
          key: session.key,
          workspaceId: session.workspaceId,
          title: session.path.split("/").at(-1) ?? session.path,
          shouldSelect: session.shouldSelect,
          replaces: session.replaces,
          isPreview: session.isPreview,
          modified: isFileSessionModified(session),
        })),
    render: (key, shown) => <FileTabView sessionKey={key} active={shown.active} />,
    // A file tab's title is the file name, which is all the icon needs.
    renderIcon: (tab) => <FileIcon path={tab.title} />,
    onClose: (key) => fileSessionStore.getState().remove(key),
    onRevealed: (key) => fileSessionStore.getState().update(key, { shouldSelect: false, replaces: undefined }),
    onPromote: (key) => fileSessionStore.getState().promote(key),
  };
}

/** Workspace files shown in the editor, one tab per file. */
export const fileTabKind = sessionTabKind("file", "file");

/** Images, video and audio, one tab per file; the preview follows the file's extension. */
export const mediaTabKind = sessionTabKind("media", "media");
