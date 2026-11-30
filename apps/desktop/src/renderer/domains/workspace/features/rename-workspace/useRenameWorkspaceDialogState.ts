import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { useEffect, useRef, useState } from "react";
import { renameWorkspace, renameWorkspaceBranch } from "../../commands/workspaceCommands";
import { workspaceName } from "../../naming";

/**
 * Rename workspace dialog draft state (desktop7 Phase 24).
 *
 * Split from the create-workspace dialog state: the rename use case owns its
 * workspace name/branch drafts, dirty detection, and submission only. Node,
 * task-run, and branch-prefix autocomplete logic belongs to create-workspace.
 */
export function useRenameWorkspaceDialogState({
  open,
  projectId,
  workspaceId,
  workspaces,
}: {
  open: boolean;
  projectId: string;
  workspaceId?: string;
  workspaces: WorkspaceRecord[];
}) {
  const [name, setName] = useState("");
  const [targetBranch, setTargetBranch] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const hasInitializedRef = useRef(false);

  const selectedWorkspace = workspaces.find(
    (workspace) => workspace.id === workspaceId && workspace.projectId === projectId && workspace.kind !== "primary",
  );

  useEffect(() => {
    if (!open) {
      hasInitializedRef.current = false;
      return;
    }
    if (hasInitializedRef.current) {
      return;
    }
    hasInitializedRef.current = true;
    setName(selectedWorkspace ? workspaceName(selectedWorkspace) : "");
    setTargetBranch(selectedWorkspace?.branch ?? "");
  }, [open, selectedWorkspace]);

  const sourceBranch = selectedWorkspace?.sourceBranch?.trim() ?? "";

  const hasRenameChanges = Boolean(
    selectedWorkspace &&
      (name.trim() !== workspaceName(selectedWorkspace).trim() ||
        targetBranch.trim() !== (selectedWorkspace.branch ?? "").trim()),
  );
  const canRename =
    Boolean(selectedWorkspace) && !isSaving && Boolean(name.trim()) && Boolean(targetBranch.trim()) && hasRenameChanges;

  const handleRename = async (): Promise<boolean> => {
    if (isSaving || !selectedWorkspace) {
      return false;
    }

    const normalizedName = name.trim();
    const normalizedTargetBranch = targetBranch.trim();
    if (!normalizedName || !normalizedTargetBranch) {
      return false;
    }

    const hasNameChanged = normalizedName !== workspaceName(selectedWorkspace).trim();
    const hasBranchChanged = normalizedTargetBranch !== (selectedWorkspace.branch ?? "").trim();
    if (!hasNameChanged && !hasBranchChanged) {
      return false;
    }

    setIsSaving(true);
    try {
      if (hasNameChanged) {
        await renameWorkspace({
          projectId,
          workspaceId: selectedWorkspace.id,
          name: normalizedName,
        });
      }
      if (hasBranchChanged) {
        await renameWorkspaceBranch({
          projectId,
          workspaceId: selectedWorkspace.id,
          branch: normalizedTargetBranch,
        });
      }
      return true;
    } finally {
      setIsSaving(false);
    }
  };

  return {
    name,
    setName,
    targetBranch,
    setTargetBranch,
    sourceBranch,
    isSaving,
    canRename,
    hasRenameChanges,
    selectedWorkspace,
    handleRename,
  };
}
