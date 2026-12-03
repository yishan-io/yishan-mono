import { DEFAULT_PROJECT_ICON_ID } from "@renderer/ui/project/projectIconPresets";
import { findProjectIconOption } from "@renderer/ui/project/projectIcons";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation } from "@tanstack/react-query";
import { updateProjectConfig } from "../../commands/updateProjectConfig";
import { type ConfigDraft, DEFAULT_ICON_BG_COLOR } from "./useConfigDraft";

/** Saves the config draft and closes the dialog. */
export function useSaveConfig(project: ProjectWithWorkspaces, draft: ConfigDraft, onClose: () => void) {
  const { mutate, isPending, error } = useMutation({
    mutationFn: () =>
      updateProjectConfig(project.id, {
        name: draft.name.trim() || project.name,
        localPath: draft.localPath,
        contextEnabled: draft.contextEnabled,
        icon: findProjectIconOption(draft.icon)?.id ?? DEFAULT_PROJECT_ICON_ID,
        color: /^#[0-9a-fA-F]{6}$/.test(draft.color) ? draft.color : DEFAULT_ICON_BG_COLOR,
        setupScript: draft.setupScript,
        postScript: draft.postScript,
        commands: draft.commands
          .map(({ name, command }) => ({ name: name.trim(), command: command.trim() }))
          .filter((item) => item.name && item.command),
      }),
    onSuccess: onClose,
  });

  return { isSaving: isPending, saveError: error && getErrorMessage(error), save: () => mutate() };
}
