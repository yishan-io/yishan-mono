import { getPreference, workspacePreference } from "@renderer/domains/preferences";
import { sessionStore } from "@renderer/domains/session";
import { i18n } from "@renderer/i18n";
import { daemonClient } from "@renderer/transport/daemon";
import type { ProjectCreateParams, ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { projectPrimaryWorkspace } from "../project/projectRules";
import { pickRandomProjectColor, pickRandomProjectIcon } from "../project/randomProjectLook";
import { getWorkspaces } from "../state/workspaceLookups";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
import { invalidateWorkspaceViews } from "../viewInvalidation";
import { applyLocalFolderImport } from "./localFolderCommands";
import { buildWorkspaceOpenProjectEntries, openWorkspaceEntries } from "./openWorkspaceEntries";
import { refreshProjects } from "./projectCache";
import { syncProjectContextLinks } from "./projectContextLinks";
import { trackSessionScope } from "./sessionScope";

/** Creates one project on the daemon and selects it; a local path without git becomes a local folder. */
export async function createProject(input: {
  name: string;
  taskPrefix: string;
  sourceTypeHint?: "unknown" | "git-local" | "git";
  path?: string;
  gitUrl?: string;
}): Promise<void> {
  const normalizedName = input.name.trim();
  const taskPrefix = input.taskPrefix.trim();
  const normalizedPath = input.path?.trim() || "";
  const normalizedGitUrl = input.gitUrl?.trim() || "";
  const isLocalSource = Boolean(normalizedPath);
  const resolvedPath = normalizedPath || normalizedGitUrl;
  if (!normalizedName || !taskPrefix || !resolvedPath) {
    return;
  }

  let inferredSourceTypeHint: "unknown" | "git-local" | "git" = input.sourceTypeHint ?? "git";
  let inferredRemoteUrl = normalizedGitUrl || undefined;

  if (isLocalSource) {
    const localPathImport = await daemonClient.call("workspace.importLocalPath", {
      path: normalizedPath,
      name: normalizedName,
      organizationId: sessionStore.getState().selectedOrganizationId || undefined,
    });
    if (localPathImport.kind === "folder" && localPathImport.folder) {
      await applyLocalFolderImport(localPathImport.folder);
      return;
    }
    inferredRemoteUrl = localPathImport.remoteUrl;
    inferredSourceTypeHint = inferredRemoteUrl ? "git" : "git-local";
  }

  const scope = trackSessionScope();
  const organizationId = scope.organizationId;
  let project: ProjectWithWorkspaces;
  try {
    if (!organizationId) throw new Error(i18n.t("project.notice.noOrganization"));
    project = await createDaemonProject({
      organizationId,
      name: normalizedName,
      taskPrefix,
      sourceTypeHint: inferredSourceTypeHint,
      repoUrl: inferredRemoteUrl,
      localPath: normalizedPath || undefined,
    });
    if (!scope.isCurrent()) return;

    // The daemon has the project now: load it with its workspaces, open its
    // checkout, then select it.
    await refreshProjects();
    if (isLocalSource) await openPrimaryWorkspaces(project, organizationId);
    if (!scope.isCurrent()) return;
    workspaceSelectionStore.getState().activateProject({
      projectId: project.id,
      workspaceId: projectPrimaryWorkspace(project)?.id ?? "",
    });
  } finally {
    scope.dispose();
  }

  // Ensure the context folder and symlinks are created for the new project's
  // known worktree paths. Without this, the `.my-context` directory is never
  // initialised for the primary workspace that already exists on disk.
  if (project.contextEnabled) {
    await syncProjectContextLinks({
      projectId: project.id,
      repoKey: project.repoKey ?? null,
      enabled: true,
    });
  }
}

async function createDaemonProject(
  input: Omit<ProjectCreateParams, "icon" | "color" | "contextEnabled">,
): Promise<ProjectWithWorkspaces> {
  try {
    const { isDefaultContextEnabled } = await getPreference(workspacePreference);
    const project = await daemonClient.call("project.create", {
      ...input,
      contextEnabled: isDefaultContextEnabled,
      icon: pickRandomProjectIcon(),
      color: pickRandomProjectColor(),
    });
    if (!project) throw new Error("Backend project response is empty");
    return project;
  } catch (error) {
    console.error("Failed to create backend project", error);
    throw new Error(getErrorMessage(error));
  }
}

/** Has the daemon open the checkout of a project just created from a local path. */
async function openPrimaryWorkspaces(project: ProjectWithWorkspaces, organizationId: string): Promise<void> {
  const primaryWorkspaces = getWorkspaces().filter(
    (workspace) => workspace.projectId === project.id && workspace.kind === "primary",
  );
  const openEntries = buildWorkspaceOpenProjectEntries(primaryWorkspaces, organizationId);
  await openWorkspaceEntries(openEntries);
  invalidateWorkspaceViews(openEntries.map((entry) => entry.worktreePath));
}
