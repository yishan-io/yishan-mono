import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { HiCubeTransparent, HiOutlineCube } from "react-icons/hi2";
import { LuFolder } from "react-icons/lu";
import { isFolderWorkspace } from "../../local-folder/localFolder";
import { isLocalCheckout } from "../../state/isLocalCheckout";

/** The icon of a workspace's kind: a folder, the project's local checkout, or a managed worktree. */
export function WorkspaceKindIcon({ workspace }: { workspace: WorkspaceRecord | undefined }) {
  if (isFolderWorkspace(workspace)) return <LuFolder size={14} />;
  if (workspace && isLocalCheckout(workspace)) return <HiOutlineCube size={14} />;
  return <HiCubeTransparent size={14} />;
}
