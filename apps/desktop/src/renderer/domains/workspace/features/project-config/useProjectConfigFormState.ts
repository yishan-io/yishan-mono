import { DEFAULT_PROJECT_ICON_ID } from "@renderer/ui/project/projectIconPresets";
import { findProjectIconOption } from "@renderer/ui/project/projectIcons";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { generateId } from "@shared/ids/generateId";
import { useEffect, useEffectEvent, useState } from "react";
import { projectPath } from "../../projectRules";

export type ProjectConfigCommandDraft = {
  id: string;
  name: string;
  command: string;
};

export type ProjectConfigDraft = {
  name: string;
  localPath: string;
  worktreePath: string;
  contextEnabled: boolean;
  icon: string;
  color: string;
  setupScript: string;
  postScript: string;
  commands: ProjectConfigCommandDraft[];
};

export const DEFAULT_ICON_BG_COLOR = "#1E66F5";

export function createProjectConfigCommandDraft(name: string, command: string): ProjectConfigCommandDraft {
  return {
    id: generateId(),
    name,
    command,
  };
}

function getDefaultDraft(): ProjectConfigDraft {
  return {
    name: "",
    localPath: "",
    worktreePath: "",
    contextEnabled: true,
    icon: DEFAULT_PROJECT_ICON_ID,
    color: DEFAULT_ICON_BG_COLOR,
    setupScript: "",
    postScript: "",
    commands: [],
  };
}

type UseProjectConfigFormStateInput = {
  open: boolean;
  repoId: string;
  projects: ProjectWithWorkspaces[];
  getDefaultWorktreeLocation: () => Promise<string>;
};

export function useProjectConfigFormState({
  open,
  repoId,
  projects,
  getDefaultWorktreeLocation,
}: UseProjectConfigFormStateInput) {
  const repo = projects.find((item) => item.id === repoId);
  const [draft, setDraft] = useState<ProjectConfigDraft>(getDefaultDraft);
  const [iconAnchorEl, setIconAnchorEl] = useState<HTMLElement | null>(null);

  const repoLocalPath = repo ? projectPath(repo) : "";
  const repoGitUrl = repo?.repoUrl ?? "";
  const repoKey = repo?.repoKey ?? repo?.id ?? "";
  const trimmedRepoLocalPath = repoLocalPath.trim();

  const initializeDraft = useEffectEvent(() => {
    if (!repo) {
      return;
    }

    let cancelled = false;
    const checkoutPath = projectPath(repo);
    setDraft({
      name: repo.name,
      localPath: checkoutPath,
      worktreePath: checkoutPath,
      contextEnabled: repo.contextEnabled,
      icon: findProjectIconOption(repo.icon)?.id ?? DEFAULT_PROJECT_ICON_ID,
      color: repo.color,
      setupScript: repo.setupScript,
      postScript: repo.postScript,
      commands: repo.commands
        .filter((item) => item.command)
        .map((item) => createProjectConfigCommandDraft(item.name || item.command, item.command)),
    });
    if (!checkoutPath) {
      // fire-and-forget: fill only the untouched default field for this open session.
      void getDefaultWorktreeLocation().then(
        (defaultPath) => {
          if (!cancelled) {
            setDraft((previous) => (previous.worktreePath ? previous : { ...previous, worktreePath: defaultPath }));
          }
        },
        () => {
          /* No default is available; keep the editable path empty. */
        },
      );
    }
    return () => {
      cancelled = true;
    };
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: The Effect Event reads fresh project data without resetting drafts on store refresh.
  useEffect(() => {
    if (open && repo?.id) {
      return initializeDraft();
    }
  }, [open, repo?.id]);

  return {
    repo,
    draft,
    setDraft,
    iconAnchorEl,
    setIconAnchorEl,
    repoLocalPath,
    repoGitUrl,
    repoKey,
    trimmedRepoLocalPath,
  };
}
