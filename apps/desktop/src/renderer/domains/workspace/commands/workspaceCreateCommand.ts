import { i18n } from "@renderer/i18n";
import { call } from "@renderer/rpc";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { projectPath } from "../projectRules";
import { getProjects } from "../state/projectLookups";

import { sessionStore } from "@renderer/domains/session";
import { workspaceCreateProgressStore } from "../../../domains/workspace/state/workspaceCreateProgressStore";
import {
  type WorkspaceLifecycleScriptWarning,
  enqueueWorkspaceErrorNotice,
  enqueueWorkspaceLifecycleWarnings,
} from "../../../domains/workspace/state/workspaceLifecycleNoticeStore";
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

/**
 * Enqueues in-app lifecycle script warning notices for one workspace.
 */
const WORKSPACE_CREATE_TIMEOUT_MS = 40 * 60 * 1_000;

export function notifyLifecycleScriptWarnings(
  workspaceName: string,
  warnings: WorkspaceLifecycleScriptWarning[] | undefined,
): void {
  if (!warnings || warnings.length === 0) {
    return;
  }

  enqueueWorkspaceLifecycleWarnings({ workspaceName, warnings });
}

function isReauthRequiredRemoteSyncWarning(message: string): boolean {
  return /authenticated api session|refresh token|unauthorized|yishan login/i.test(message);
}

/** Creates one workspace through the daemon and starts progress tracking after acceptance. */
export async function createWorkspace(input: CreateWorkspaceInput): Promise<string | undefined> {
  const normalizedName = input.name.trim();
  const projectId = input.projectId;

  if (!projectId || !normalizedName) {
    return;
  }

  const project = getProjects().find((item) => item.id === projectId);
  const organizationId = sessionStore.getState().selectedOrganizationId?.trim() || "";

  const repoKey = project?.repoKey?.trim() || project?.id || "";
  const sourcePath = project ? projectPath(project) : "";
  const sourceBranch = input.sourceBranch?.trim() || "";
  const targetBranch = input.targetBranch?.trim() || sourceBranch;
  const missingPrerequisiteMessage = !organizationId
    ? i18n.t("workspace.notice.noOrganization")
    : !repoKey
      ? i18n.t("workspace.notice.noRepoKey")
      : !sourcePath
        ? i18n.t("workspace.notice.noLocalPath")
        : !sourceBranch
          ? i18n.t("workspace.notice.noSourceBranch")
          : !targetBranch
            ? i18n.t("workspace.notice.noTargetBranch")
            : undefined;
  if (missingPrerequisiteMessage) {
    enqueueWorkspaceErrorNotice({
      title: i18n.t("workspace.notice.createFailed"),
      message: missingPrerequisiteMessage,
    });
    return;
  }

  const normalizedNodeId = input.nodeId?.trim() || "";

  let workspaceId: string;
  try {
    ({ id: workspaceId } = await call(
      "workspace.create",
      {
        organizationId,
        nodeId: normalizedNodeId || undefined,
        localTaskId: input.localTaskId?.trim() || undefined,
        projectId,
        repoKey,
        workspaceName: normalizedName,
        sourcePath,
        sourceBranch,
        targetBranch,
        contextEnabled: project?.contextEnabled ?? workspaceSettingsStore.getState().isDefaultContextEnabled,
        setupHook: project?.setupScript?.trim() || undefined,
        taskRun: input.taskRun,
      },
      WORKSPACE_CREATE_TIMEOUT_MS,
    ));
  } catch (error) {
    const message = getErrorMessage(error) || i18n.t("workspace.notice.createError");
    const daemonPrefixMatch = message.match(/^daemon RPC error -?\d+:\s*(.*)$/s);
    enqueueWorkspaceErrorNotice({
      title: i18n.t("workspace.notice.createFailed"),
      message: daemonPrefixMatch?.[1]?.trim() || message,
    });
    return;
  }

  workspaceCreateProgressStore.getState().startWorkspaceCreateProgress(workspaceId);

  return workspaceId;
}
