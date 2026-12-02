import type { TabKindDefinition } from "@renderer/app/contracts/tabs";
import { FileTabIcon } from "@renderer/ui/file/FileTabIcon";
import { FileTabView } from "./features/file-tab/FileTabView";
import { type FileSession, fileSessionStore, isFileSessionModified } from "./state/fileSessionStore";

function sessionTabKind(kind: string, view: FileSession["view"]): TabKindDefinition {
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
          reveal: session.reveal,
          replaces: session.replaces,
          preview: session.preview,
          modified: isFileSessionModified(session),
        })),
    render: (key, shown) => (
      <FileTabView sessionKey={key} active={shown.active} focusRequestKey={shown.focusRequestKey} />
    ),
    // A file tab's title is the file name, which is all the icon needs.
    renderIcon: (tab) => <FileTabIcon path={tab.title} />,
    onClose: (key) => fileSessionStore.getState().remove(key),
    onRevealed: (key) => fileSessionStore.getState().update(key, { reveal: false, replaces: undefined }),
    onPromote: (key) => fileSessionStore.getState().promote(key),
  };
}

/** Workspace files shown in the editor, one tab per file. */
export const fileTabKind = sessionTabKind("file", "file");

/** Images, video and audio, one tab per file; the preview follows the file's extension. */
export const mediaTabKind = sessionTabKind("media", "media");
