import { WorkspaceFields } from "@renderer/ui/workspace/WorkspaceFields";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { renameWorkspace, renameWorkspaceBranch } from "../../commands/workspaceCommands";
import { workspaceName } from "../../display/workspaceDisplayNames";
import { WorkspaceDialog } from "../workspace-dialog/WorkspaceDialog";

type Props = {
  workspace: WorkspaceRecord;
  onClose: () => void;
};

/** The dialog that renames a workspace and its branch. */
export function RenameWorkspaceDialogView({ workspace, onClose }: Props) {
  const { t } = useTranslation();
  const currentName = workspaceName(workspace).trim();
  const currentBranch = workspace.branch?.trim() ?? "";
  const [nameDraft, setName] = useState(currentName);
  const [branchDraft, setBranch] = useState(currentBranch);
  const name = nameDraft.trim();
  const branch = branchDraft.trim();

  const { mutate, isPending, error } = useMutation({
    mutationFn: async () => {
      const target = { projectId: workspace.projectId, workspaceId: workspace.id };
      if (name !== currentName) await renameWorkspace({ ...target, name });
      if (branch !== currentBranch) await renameWorkspaceBranch({ ...target, branch });
    },
    onSuccess: onClose,
  });

  const hasChanges = name !== currentName || branch !== currentBranch;

  return (
    <WorkspaceDialog
      title={t("workspace.rename.title")}
      submitLabel={t("workspace.actions.rename")}
      canSubmit={Boolean(name && branch) && hasChanges && !isPending}
      busy={isPending}
      error={error && getErrorMessage(error)}
      onSubmit={() => mutate()}
      onClose={onClose}
    >
      <WorkspaceFields
        name={nameDraft}
        onNameChange={setName}
        targetBranch={branchDraft}
        branchInputPlaceholder={t("workspace.rename.branchNameLabel")}
        onTargetBranchChange={setBranch}
      />
    </WorkspaceDialog>
  );
}
