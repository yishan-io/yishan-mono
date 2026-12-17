import type { ProjectWithWorkspaces } from "@yishan-io/core/daemon/generated";
import { isGitProject, useProject } from "../../queries/projectLookups";
import { useWorkspace } from "../../queries/workspaceLookups";

export type ProjectCommand = { name: string; command: string };

/**
 * The commands of a workspace's project that can run: each has a name and a command line. A folder
 * project has no commands, so the result is null.
 */
export function useProjectCommands(
  workspaceId: string,
): { project: ProjectWithWorkspaces; commands: ProjectCommand[] } | null {
  const workspace = useWorkspace(workspaceId);
  const project = useProject(workspace?.projectId ?? null);
  if (!project || !isGitProject(project)) return null;
  const commands = (project.commands ?? []).filter((item) => item.name.trim() && item.command.trim());
  return { project, commands };
}
