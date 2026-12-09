import { Box, Stack } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { ProjectField } from "@renderer/ui/project/ProjectField";
import { WorkspaceFields } from "@renderer/ui/workspace/WorkspaceFields";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { isGitProject, useVisibleProjects } from "../../queries/projectLookups";
import { WorkspaceDialog } from "../workspace-dialog/WorkspaceDialog";
import { SourceBranchSelect } from "./SourceBranchSelect";
import { TaskRunFields } from "./TaskRunFields";
import { useCreateWorkspaceForm } from "./useCreateWorkspaceForm";

type Props = {
  projectId: string;
  onClose: () => void;
};

/** The create-workspace dialog. */
export function CreateWorkspaceDialog({ projectId, onClose }: Props) {
  const { t } = useTranslation();
  // A folder project has its one workspace and cannot have more.
  const visibleProjects = useVisibleProjects();
  const projects = useMemo(() => visibleProjects.filter(isGitProject), [visibleProjects]);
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
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <FormField label={t("workspace.create.project")}>
            {({ id }) => (
              <ProjectField
                id={id}
                options={projects}
                value={form.projectId}
                onChange={(projectId) => projectId && form.setProjectId(projectId)}
              />
            )}
          </FormField>
        </Box>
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
        agents={form.taskAgents}
        agent={form.taskAgent}
        onAgentChange={form.setTaskAgent}
        disabled={form.isCreating}
      />
    </WorkspaceDialog>
  );
}
