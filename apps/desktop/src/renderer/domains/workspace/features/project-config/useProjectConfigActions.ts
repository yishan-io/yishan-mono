import { DEFAULT_PROJECT_ICON_ID } from "@renderer/ui/project/projectIconPresets";
import { findProjectIconOption } from "@renderer/ui/project/projectIcons";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useEffectEvent } from "react";
import { updateProjectConfig } from "../../commands/projectCommands";
import { DEFAULT_ICON_BG_COLOR, type ProjectConfigDraft } from "./useProjectConfigFormState";

type ProjectLike = {
  id: string;
  name: string;
};

type UseProjectConfigActionsInput = {
  open: boolean;
  repo?: ProjectLike;
  draft: ProjectConfigDraft;
  onClose: () => void;
};

export function useProjectConfigActions({ open, repo, draft, onClose }: UseProjectConfigActionsInput) {
  const updateProjectConfigMutation = useMutation({
    mutationFn: async (payload: {
      projectId: string;
      config: {
        name: string;
        localPath: string;
        contextEnabled?: boolean;
        icon?: string;
        color?: string;
        setupScript?: string;
        postScript?: string;
        commands?: Array<{ name: string; command: string }>;
      };
    }) => {
      await updateProjectConfig(payload.projectId, payload.config);
    },
    onSuccess: () => {
      onClose();
    },
    onError: (error) => {
      console.error("Failed to update project config", error);
    },
  });

  const { reset } = updateProjectConfigMutation;
  const dismissSaveError = useEffectEvent(() => {
    // Resetting a pending mutation detaches its observer and loses the eventual error.
    if (!updateProjectConfigMutation.isPending) {
      reset();
    }
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: Effect Events are non-reactive; reset only at dialog/project session boundaries.
  useEffect(() => {
    dismissSaveError();
  }, [open, repo?.id]);

  const handleSave = () => {
    if (!repo || updateProjectConfigMutation.isPending) {
      return;
    }

    const normalizedIconBgColor = /^#[0-9a-fA-F]{6}$/.test(draft.color) ? draft.color : DEFAULT_ICON_BG_COLOR;
    updateProjectConfigMutation.mutate({
      projectId: repo.id,
      config: {
        name: draft.name.trim() || repo.name,
        localPath: draft.localPath,
        contextEnabled: draft.contextEnabled,
        icon: findProjectIconOption(draft.icon)?.id ?? DEFAULT_PROJECT_ICON_ID,
        color: normalizedIconBgColor,
        setupScript: draft.setupScript,
        postScript: draft.postScript,
        commands: draft.commands
          .map(({ id: _id, name, command }) => ({
            name: name.trim(),
            command: command.trim(),
          }))
          .filter((item) => item.name.length > 0 && item.command.length > 0),
      },
    });
  };

  return {
    isSaving: updateProjectConfigMutation.isPending,
    saveError: updateProjectConfigMutation.isError ? getErrorMessage(updateProjectConfigMutation.error) : null,
    handleSave,
  };
}
