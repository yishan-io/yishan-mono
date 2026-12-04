import { DEFAULT_PROJECT_ICON_ID } from "@renderer/ui/project/projectIconPresets";
import { findProjectIconOption } from "@renderer/ui/project/projectIcons";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { generateId } from "@shared/ids/generateId";
import { useState } from "react";
import { projectPrimaryWorkspace } from "../../queries/projectLookups";

export type CommandDraft = {
  id: string;
  name: string;
  command: string;
};

export type ConfigDraft = {
  name: string;
  localPath: string;
  contextEnabled: boolean;
  icon: string;
  color: string;
  setupScript: string;
  postScript: string;
  commands: CommandDraft[];
};

export const DEFAULT_ICON_BG_COLOR = "#1E66F5";

export function createCommandDraft(name: string, command: string): CommandDraft {
  return {
    id: generateId(),
    name,
    command,
  };
}

function createConfigDraft(project: ProjectWithWorkspaces): ConfigDraft {
  return {
    name: project.name,
    localPath: projectPrimaryWorkspace(project)?.localPath ?? "",
    contextEnabled: project.contextEnabled,
    icon: findProjectIconOption(project.icon)?.id ?? DEFAULT_PROJECT_ICON_ID,
    color: project.color,
    setupScript: project.setupScript,
    postScript: project.postScript,
    commands: project.commands
      .filter((item) => item.command)
      .map((item) => createCommandDraft(item.name || item.command, item.command)),
  };
}

/** The edits to a project's config; a refresh of the project does not touch them. */
export function useConfigDraft(project: ProjectWithWorkspaces) {
  return useState<ConfigDraft>(() => createConfigDraft(project));
}
