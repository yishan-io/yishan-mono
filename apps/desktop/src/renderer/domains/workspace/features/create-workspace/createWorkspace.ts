import { daemonClient } from "@renderer/transport/daemon";
import { workspaceStore } from "../../state/workspaceStore";

type CreateWorkspaceInput = {
  projectId: string;
  name: string;
  sourceBranch: string;
  targetBranch: string;
  localTaskId?: string;
  taskRun?: {
    agentKind: string;
    prompt: string;
    model?: string;
  };
};

const WORKSPACE_CREATE_TIMEOUT_MS = 40 * 60 * 1_000;

/**
 * Asks the daemon to create a workspace and starts tracking its progress once
 * accepted. Rejects when it is not; a later failure arrives as a daemon event.
 */
export async function createWorkspace(input: CreateWorkspaceInput): Promise<string> {
  const { id: workspaceId } = await daemonClient.call(
    "workspace.create",
    {
      projectId: input.projectId,
      workspaceName: input.name,
      branch: input.targetBranch,
      sourceBranch: input.sourceBranch,
      localTaskId: input.localTaskId,
      taskRun: input.taskRun,
    },
    WORKSPACE_CREATE_TIMEOUT_MS,
  );
  workspaceStore.getState().startCreateSteps(workspaceId);
  return workspaceId;
}
