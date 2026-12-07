import { ProjectIcon } from "@renderer/ui/project/ProjectIcon";
import { PrimaryWorkspaceIcon, WorkspaceIcon } from "@renderer/ui/workspace/workspaceIcons";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";

/**
 * The icon of a workspace's kind, as in the sidebar: a local folder's chosen icon in its color,
 * the project's primary workspace, or another workspace.
 */
export function WorkspaceKindIcon({ workspace }: { workspace: WorkspaceRecord | undefined }) {
  if (workspace?.kind === "folder") return <ProjectIcon icon={workspace.icon} color={workspace.color} size={14} />;
  if (workspace?.kind === "primary") return <PrimaryWorkspaceIcon size={14} />;
  return <WorkspaceIcon size={14} />;
}
