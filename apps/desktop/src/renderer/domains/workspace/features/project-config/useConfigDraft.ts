import { DEFAULT_PROJECT_ICON_ID } from "@renderer/ui/project/projectIconPresets";
import { findProjectIconOption } from "@renderer/ui/project/projectIcons";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { generateId } from "@shared/ids/generateId";
import { useEffect, useEffectEvent, useState } from "react";
import { projectPath } from "../../projectRules";

export type CommandDraft = {
  id: string;
  name: string;
  command: string;
};

export type ConfigDraft = {
  name: string;
  localPath: string;
  worktreePath: string;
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

function getDefaultDraft(): ConfigDraft {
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

type Input = {
  open: boolean;
  repoId: string;
  projects: ProjectWithWorkspaces[];
  getDefaultWorktreeLocation: () => Promise<string>;
};

export function useConfigDraft({ open, repoId, projects, getDefaultWorktreeLocation }: Input) {
  const repo = projects.find((item) => item.id === repoId);
  const [draft, setDraft] = useState<ConfigDraft>(getDefaultDraft);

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
        .map((item) => createCommandDraft(item.name || item.command, item.command)),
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

  return { repo, draft, setDraft };
}
