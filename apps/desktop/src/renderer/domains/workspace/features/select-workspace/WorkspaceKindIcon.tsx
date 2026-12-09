import { PrimaryWorkspaceIcon, WorkspaceIcon } from "@renderer/ui/workspace/workspaceIcons";
import type { WorkspaceRecord } from "@yishan-io/core/daemon/generated";

/** The icon of a workspace's kind, as in the sidebar: the project's primary workspace, or another workspace. */
export function WorkspaceKindIcon({ workspace }: { workspace: WorkspaceRecord | undefined }) {
  if (workspace?.kind === "primary") return <PrimaryWorkspaceIcon size={14} />;
  return <WorkspaceIcon size={14} />;
}
