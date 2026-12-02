import { Dialog, DialogContent, DialogTitle, Stack } from "@mui/material";
import { call } from "@renderer/rpc";
import { supportsGitFeatures } from "../../projectRules";
import { filterVisibleProjects } from "../../projectRules";
import { useProjects, useVisibleProjectIds } from "../../state/projectLookups";

import { getRendererPlatform } from "@renderer/platform/platform";
import type { KeyboardEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { sessionStore } from "@renderer/domains/session";
import { WorkspaceDetailsSection } from "@renderer/ui/workspace/WorkspaceDetailsSection";
import { WorkspaceDialogSubmitButton } from "@renderer/ui/workspace/WorkspaceDialogSubmitButton";
import { createWorkspace } from "../../commands/workspaceCommands";
import { useWorkspaceBranchPrefixSettings } from "../../hooks/useWorkspaceBranchPrefixSettings";
import { getWorkspaceByWorktreePath, useWorkspaces } from "../../state/workspaceLookups";
import { ProjectAndSourceBranchSection } from "./createWorkspaceDialog/ProjectAndSourceBranchSection";
import { useCreateWorkspaceDialogState } from "./useCreateWorkspaceDialogState";
import { resolveTargetBranchForCreate } from "./workspaceBranchNaming";

/**
 * Lists a repository's branches. Module-level so its identity is stable: the dialog state lists it
 * in the dependencies of the branch-loading effect.
 */
function listGitBranches({
  workspaceId,
  workspaceWorktreePath,
}: { workspaceId?: string; workspaceWorktreePath?: string }) {
  return call("git.branches", {
    workspaceId: workspaceId ?? getWorkspaceByWorktreePath(workspaceWorktreePath)?.id ?? "",
  });
}

/** The task-run draft the dialog owns and submits; the section that edits it comes from the caller. */
export type CreateWorkspaceTaskRunDraft = {
  taskPrompt: string;
  onTaskPromptChange: (prompt: string) => void;
  taskModel: string;
  onTaskModelChange: (model: string) => void;
  isCreatingWorkspace: boolean;
};

type CreateWorkspaceDialogViewProps = {
  open: boolean;
  projectId: string;
  onClose: () => void;
  /**
   * Renders the optional "run a task in the new workspace" section (agent prompt and model).
   * The agent Domain provides it; the app composes it into the dialog.
   */
  renderTaskRunSection?: (draft: CreateWorkspaceTaskRunDraft) => ReactNode;
};

/** Renders the create-workspace dialog (desktop7 Phase 24 — rename mode split into rename-workspace). */
export function CreateWorkspaceDialogView({
  open,
  projectId,
  onClose,
  renderTaskRunSection,
}: CreateWorkspaceDialogViewProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const daemonId = sessionStore((state) => state.daemonId);
  const projects = useProjects();
  const displayProjectIds = useVisibleProjectIds() ?? [];
  const workspaces = useWorkspaces();
  const { prefixMode, customPrefix } = useWorkspaceBranchPrefixSettings();

  useDialogRegistration(open);

  // Non-git projects have no worktrees; keep the dialog closed even if it was
  // already open when the target project changed.
  const targetProject = projects.find((item) => item.id === projectId);
  const isTargetNonGit = Boolean(projectId) && !supportsGitFeatures(targetProject?.sourceType);

  // Create mode: only git-capable projects can receive worktrees, so non-git
  // projects are excluded from the project dropdown.
  const selectableProjects = filterVisibleProjects(projects, displayProjectIds).filter((project) =>
    supportsGitFeatures(project.sourceType),
  );
  const {
    selectedProjectId,
    setSelectedProjectId,
    sourceBranchOptions,
    sourceBranchGroups,
    sourceBranch,
    setSourceBranch,
    sourceBranchMenuAnchorEl,
    setSourceBranchMenuAnchorEl,
    isLoadingSourceBranches,
    name,
    setName,
    targetBranch,
    setTargetBranch,
    hasEditedTargetBranchRef,
    isCreatingWorkspace,
    setIsCreatingWorkspace,
    resetDraftInputs,
    defaultBranchPrefix,
    taskPrompt,
    setTaskPrompt,
    taskModel,
    setTaskModel,
  } = useCreateWorkspaceDialogState({
    open,
    projectId,
    projects: selectableProjects,
    workspaces,
    prefixMode,
    customPrefix,
    listGitBranches,
  });

  const canCreateWorkspace =
    Boolean(selectedProjectId) &&
    !isLoadingSourceBranches &&
    !isCreatingWorkspace &&
    Boolean(name.trim()) &&
    Boolean(sourceBranch.trim()) &&
    Boolean(targetBranch.trim());
  const submitShortcutLabel = getRendererPlatform() === "darwin" ? "⌘↵" : "Ctrl+↵";
  const sourceBranchSelectValue = sourceBranchOptions.includes(sourceBranch) ? sourceBranch : "";
  const isSelectedSourceBranchWorktree = sourceBranchGroups.worktreeBranches.includes(sourceBranchSelectValue);

  const handleCreateWorkspace = async () => {
    if (isCreatingWorkspace) {
      return;
    }

    const normalizedName = name.trim();
    if (!selectedProjectId || !normalizedName) {
      return;
    }

    const normalizedTargetBranch = resolveTargetBranchForCreate({
      workspaceName: normalizedName,
      branchInput: targetBranch,
      branchPrefix: defaultBranchPrefix,
    });

    setIsCreatingWorkspace(true);
    try {
      const createdWorkspaceId = await createWorkspace({
        projectId: selectedProjectId,
        name: normalizedName,
        sourceBranch: sourceBranch.trim() || undefined,
        targetBranch: normalizedTargetBranch,
        // Workspaces are always created on this machine's daemon.
        nodeId: daemonId || undefined,
        taskRun: taskPrompt.trim()
          ? {
              agentKind: "pi",
              prompt: taskPrompt.trim(),
              model: taskModel.trim() || undefined,
            }
          : undefined,
      });
      resetDraftInputs();
      onClose();
      if (createdWorkspaceId) {
        // Workspace route paths are owned by app/routes/workspaceNavigation
        // (desktop8 Phase 30); the create flow navigates with the same shape.
        navigate(`/?workspaceId=${createdWorkspaceId}`);
      }
    } finally {
      setIsCreatingWorkspace(false);
    }
  };

  const handleDialogKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && canCreateWorkspace) {
      event.preventDefault();
      void handleCreateWorkspace();
    }
  };

  return (
    <Dialog
      open={open && !isTargetNonGit}
      onClose={onClose}
      onKeyDown={handleDialogKeyDown}
      fullWidth
      maxWidth="sm"
      slotProps={{ paper: { sx: { borderRadius: 3 } } }}
    >
      <DialogTitle sx={{ pb: 1 }}>{t("workspace.create.title")}</DialogTitle>
      <DialogContent sx={{ p: 2.5 }}>
        <Stack spacing={2}>
          <ProjectAndSourceBranchSection
            selectableProjects={selectableProjects}
            selectedProjectId={selectedProjectId}
            onProjectChange={setSelectedProjectId}
            sourceBranchOptions={sourceBranchOptions}
            sourceBranchGroups={sourceBranchGroups}
            sourceBranchSelectValue={sourceBranchSelectValue}
            onSourceBranchChange={(branch) => {
              setSourceBranch(branch);
              setSourceBranchMenuAnchorEl(null);
            }}
            sourceBranchMenuAnchorEl={sourceBranchMenuAnchorEl}
            onSourceBranchMenuOpen={setSourceBranchMenuAnchorEl}
            onSourceBranchMenuClose={() => setSourceBranchMenuAnchorEl(null)}
            isLoadingSourceBranches={isLoadingSourceBranches}
            isSelectedSourceBranchWorktree={isSelectedSourceBranchWorktree}
          />
          <WorkspaceDetailsSection
            name={name}
            onNameChange={setName}
            targetBranch={targetBranch}
            branchInputPlaceholder={t("workspace.create.branchNameLabel")}
            onTargetBranchChange={(branch) => {
              setTargetBranch(branch);
              hasEditedTargetBranchRef.current = true;
            }}
          />
          {renderTaskRunSection?.({
            taskPrompt,
            onTaskPromptChange: setTaskPrompt,
            taskModel,
            onTaskModelChange: setTaskModel,
            isCreatingWorkspace,
          })}
          <WorkspaceDialogSubmitButton
            submitLabel={t("workspace.actions.create")}
            submitShortcutLabel={submitShortcutLabel}
            isCreatingWorkspace={isCreatingWorkspace}
            disabled={!canCreateWorkspace}
            onClick={() => {
              void handleCreateWorkspace();
            }}
          />
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
