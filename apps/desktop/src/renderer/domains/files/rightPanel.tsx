import type { RightPanel } from "@renderer/app/contracts/rightPanels";
import { LuFolderTree } from "react-icons/lu";
import { FileManagerView } from "./features/file-manager/FileManagerView";

/** The workspace file tree. */
export const filesRightPanel: RightPanel = {
  id: "files",
  labelKey: "files.files",
  icon: LuFolderTree,
  shortcutId: "activate-files-pane",
  render: () => <FileManagerView />,
};
