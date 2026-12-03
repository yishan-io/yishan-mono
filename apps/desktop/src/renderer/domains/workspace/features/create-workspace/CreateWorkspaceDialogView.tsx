import { Stack } from "@mui/material";
import { WorkspaceFields } from "@renderer/ui/workspace/WorkspaceFields";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useTranslation } from "react-i18next";
import { supportsGitFeatures } from "../../project/projectRules";
import { useVisibleProjects } from "../../state/projectLookups";
import { WorkspaceDialog } from "../workspace-dialog/WorkspaceDialog";
import { ProjectSelect } from "./ProjectSelect";
import { SourceBranchSelect } from "./SourceBranchSelect";
import { TaskRunFields } from "./TaskRunFields";
import { useCreateWorkspaceForm } from "./useCreateWorkspaceForm";

type Props = {
  projectId: string;
  onClose: () => void;
};

/** The create-workspace dialog. */
export function CreateWorkspaceDialogView({ projectId, onClose }: Props) {
  const { t } = useTranslation();
  // Only projects with git can have worktrees.
  const projects = useVisibleProjects().filter((project) => supportsGitFeatures(project.sourceType));
  const form = useCreateWorkspaceForm(projects, projectId, onClose);

  return (
    <WorkspaceDialog
      title={t("workspace.create.title")}
      submitLabel={t("workspace.actions.create")}
      canSubmit={form.canSubmit}
      busy={form.isCreating}
      error={form.error && getErrorMessage(form.error)}
      onSubmit={form.submit}
      onClose={onClose}
    >
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
        <ProjectSelect projects={projects} projectId={form.projectId} onChange={form.setProjectId} />
        <SourceBranchSelect
          groups={form.groups}
          value={form.sourceBranch}
          isLoading={form.isLoadingBranches}
          disabled={!form.sourceBranch}
          onChange={form.setSourceBranch}
        />
      </Stack>
      <WorkspaceFields
        name={form.name}
        onNameChange={form.setName}
        targetBranch={form.targetBranch}
        branchInputPlaceholder={t("workspace.create.branchNameLabel")}
        onTargetBranchChange={form.setTargetBranch}
      />
      <TaskRunFields
        prompt={form.taskPrompt}
        onPromptChange={form.setTaskPrompt}
        model={form.taskModel}
        onModelChange={form.setTaskModel}
        disabled={form.isCreating}
      />
    </WorkspaceDialog>
  );
}
