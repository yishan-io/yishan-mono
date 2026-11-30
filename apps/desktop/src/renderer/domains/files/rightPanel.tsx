import type { RightPanelDefinition } from "@renderer/app/contracts/rightPanels";
import { LuFolderTree } from "react-icons/lu";
import { FileManagerView } from "./features/file-manager/FileManagerView";

/** The workspace file tree. */
export const filesRightPanel: RightPanelDefinition = {
  id: "files",
  labelKey: "files.files",
  icon: LuFolderTree,
  shortcutId: "activate-files-pane",
  render: () => <FileManagerView />,
};
