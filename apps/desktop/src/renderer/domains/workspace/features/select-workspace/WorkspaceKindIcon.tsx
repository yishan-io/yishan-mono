import { PrimaryWorkspaceIcon, WorkspaceIcon } from "@renderer/ui/workspace/workspaceIcons";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { LuFolder } from "react-icons/lu";

/** The icon of a workspace's kind: a folder, the project's primary workspace, or another workspace, as in the sidebar. */
export function WorkspaceKindIcon({ workspace }: { workspace: WorkspaceRecord | undefined }) {
  if (workspace?.kind === "folder") return <LuFolder size={14} />;
  if (workspace?.kind === "primary") return <PrimaryWorkspaceIcon size={14} />;
  return <WorkspaceIcon size={14} />;
}
