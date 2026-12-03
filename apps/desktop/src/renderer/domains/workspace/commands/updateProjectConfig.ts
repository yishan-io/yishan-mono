import { i18n } from "@renderer/i18n";
import { daemonClient } from "@renderer/transport/daemon";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { getProject } from "../queries/projectLookups";
import { updateCachedProjects } from "../queries/workspaceCache";
import { syncProjectContextLinks } from "./projectContextLinks";
import { prepareProjectPathChange, syncProjectPathChange } from "./projectPathChange";
import { trackSessionScope } from "./sessionScope";

/** Persists project config to the local daemon and updates local config state when successful. */
export async function updateProjectConfig(
  projectId: string,
  input: {
    name: string;
    localPath?: string;
    contextEnabled?: boolean;
    icon?: string;
    color?: string;
    setupScript?: string;
    postScript?: string;
    commands?: Array<{ name: string; command: string }>;
  },
): Promise<void> {
  const { localPath, ...config } = input;
  const scope = trackSessionScope();
  try {
    const { organizationId } = scope;
    if (!organizationId) throw new Error(i18n.t("project.notice.noOrganization"));
    const project = getProject(projectId);
    if (!project) throw new Error(i18n.t("project.notice.notFound"));
    const previousContextEnabled = project.contextEnabled;

    const pathChange = await prepareProjectPathChange(project, localPath);
    if (!scope.isCurrent()) return;
    const updatedProject = await daemonClient.call("project.update", {
      organizationId,
      projectId,
      localPath: pathChange?.localPath,
      ...config,
    });

    if (!scope.isCurrent()) return;
    if (pathChange) await syncProjectPathChange(projectId, organizationId, pathChange, scope.isCurrent);
    if (!scope.isCurrent()) return;

    updateCachedProjects((draft) =>
      applyProjectConfig(draft, projectId, {
        ...config,
        name: updatedProject.name,
        contextEnabled: updatedProject.contextEnabled,
        icon: updatedProject.icon,
        color: updatedProject.color,
        setupScript: updatedProject.setupScript,
        postScript: updatedProject.postScript,
        commands: updatedProject.commands ?? config.commands,
      }),
    );

    if (config.contextEnabled !== undefined && updatedProject.contextEnabled !== previousContextEnabled) {
      await syncProjectContextLinks(
        {
          projectId,
          repoKey: updatedProject.repoKey ?? project.repoKey ?? project.id,
          enabled: updatedProject.contextEnabled,
        },
        scope.isCurrent,
      );
    }
  } finally {
    scope.dispose();
  }
}

/** Writes saved config onto the cached project; the daemon already stores it. */
function applyProjectConfig(
  projects: ProjectWithWorkspaces[],
  projectId: string,
  config: Pick<
    ProjectWithWorkspaces,
    "name" | "contextEnabled" | "icon" | "color" | "setupScript" | "postScript" | "commands"
  >,
): void {
  const project = projects.find((candidate) => candidate.id === projectId);
  if (!project) return;
  project.name = config.name;
  project.contextEnabled = config.contextEnabled ?? project.contextEnabled;
  project.icon = config.icon ?? project.icon;
  project.color = config.color ?? project.color;
  project.setupScript = config.setupScript ?? project.setupScript;
  project.postScript = config.postScript ?? project.postScript;
  project.commands = config.commands ?? project.commands;
}
