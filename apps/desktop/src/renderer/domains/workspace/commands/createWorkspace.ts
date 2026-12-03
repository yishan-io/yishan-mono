import { i18n } from "@renderer/i18n";
import { daemonClient } from "@renderer/transport/daemon";
import { projectPath } from "../project/projectRules";
import { getProject } from "../state/projectLookups";

import { sessionStore } from "@renderer/domains/session";
import { workspaceCreateProgressStore } from "../state/workspaceCreateProgressStore";
import { workspaceSettingsStore } from "../state/workspaceSettingsStore";

type CreateWorkspaceInput = {
  projectId: string;
  name: string;
  sourceBranch?: string;
  targetBranch?: string;
  nodeId?: string;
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
  const project = getProject(input.projectId);
  const organizationId = sessionStore.getState().selectedOrganizationId?.trim();
  if (!organizationId) throw new Error(i18n.t("workspace.notice.noOrganization"));
  if (!project) throw new Error(i18n.t("workspace.notice.noRepoKey"));
  const sourcePath = projectPath(project);
  if (!sourcePath) throw new Error(i18n.t("workspace.notice.noLocalPath"));
  const sourceBranch = input.sourceBranch?.trim();
  if (!sourceBranch) throw new Error(i18n.t("workspace.notice.noSourceBranch"));

  const { id: workspaceId } = await daemonClient.call(
    "workspace.create",
    {
      organizationId,
      nodeId: input.nodeId?.trim() || undefined,
      localTaskId: input.localTaskId?.trim() || undefined,
      projectId: project.id,
      repoKey: project.repoKey?.trim() || project.id,
      workspaceName: input.name.trim(),
      sourcePath,
      sourceBranch,
      targetBranch: input.targetBranch?.trim() || sourceBranch,
      contextEnabled: project.contextEnabled ?? workspaceSettingsStore.getState().isDefaultContextEnabled,
      setupHook: project.setupScript?.trim() || undefined,
      taskRun: input.taskRun,
    },
    WORKSPACE_CREATE_TIMEOUT_MS,
  );
  workspaceCreateProgressStore.getState().startWorkspaceCreateProgress(workspaceId);
  return workspaceId;
}
