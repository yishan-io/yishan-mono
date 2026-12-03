import { daemonClient } from "@renderer/transport/daemon";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { getProjects } from "../state/projectLookups";
import { updateCachedProjects } from "./projectCache";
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
  const project = getProjects().find((item) => item.id === projectId);
  if (!project) {
    return;
  }

  const { localPath, ...config } = input;
  const previousContextEnabled = project.contextEnabled ?? true;

  const scope = trackSessionScope();
  const selectedOrganizationId = scope.organizationId;
  try {
    const pathChange = await prepareProjectPathChange(project, localPath, selectedOrganizationId);
    if (!scope.isCurrent()) return;
    if (selectedOrganizationId) {
      try {
        const updatedProject = await daemonClient.call("project.update", {
          organizationId: selectedOrganizationId,
          projectId,
          localPath: pathChange?.localPath,
          name: config.name,
          icon: config.icon,
          color: config.color,
          setupScript: config.setupScript,
          postScript: config.postScript,
          commands: config.commands,
          contextEnabled: config.contextEnabled,
        });

        if (!scope.isCurrent()) return;
        if (pathChange) await syncProjectPathChange(projectId, selectedOrganizationId, pathChange, scope.isCurrent);
        if (!scope.isCurrent()) return;

        const persistedConfig = {
          ...config,
          name: updatedProject.name,
          contextEnabled: updatedProject.contextEnabled,
          icon: updatedProject.icon,
          color: updatedProject.color,
          setupScript: updatedProject.setupScript,
          postScript: updatedProject.postScript,
          commands: updatedProject.commands ?? config.commands,
        };

        updateCachedProjects((draft) => applyProjectConfig(draft, projectId, persistedConfig));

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
        return;
      } catch (error) {
        console.error("Failed to update backend project", error);
        throw new Error(getErrorMessage(error));
      }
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
