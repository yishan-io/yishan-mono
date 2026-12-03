import type { RightPanel } from "@renderer/app/contracts/rightPanels";
import { LuFolderTree } from "react-icons/lu";
import { FileManagerView, type UseChangeKinds } from "./features/file-manager/FileManagerView";

/** The workspace file tree. `useChangeKinds` tells how files changed, for their badges. */
export function filesRightPanel(useChangeKinds: UseChangeKinds): RightPanel {
  return {
    id: "files",
    labelKey: "files.files",
    icon: LuFolderTree,
    shortcutId: "activate-files-pane",
    render: () => <FileManagerView useChangeKinds={useChangeKinds} />,
  };
}
