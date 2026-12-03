import { sessionStore } from "@renderer/domains/session";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { createWorkspace } from "../../commands/createWorkspace";
import { openNewWorkspace } from "../../commands/openNewWorkspace";
import { useBranchPrefix } from "../../hooks/useBranchPrefix";
import { hasBranch, useSourceBranches } from "./useSourceBranches";
import { resolveTargetBranchForCreate, suggestTargetBranchName } from "./workspaceBranchNaming";

/**
 * The create-workspace form. Project, source branch and target branch follow
 * their defaults until the user picks or types one.
 */
export function useCreateWorkspaceForm(
  projects: ProjectWithWorkspaces[],
  initialProjectId: string,
  onClose: () => void,
) {
  const [pickedProjectId, setProjectId] = useState(initialProjectId);
  const [pickedSourceBranch, setSourceBranch] = useState("");
  const [name, setName] = useState("");
  const [typedTargetBranch, setTargetBranch] = useState<string | null>(null);
  const [taskPrompt, setTaskPrompt] = useState("");
  const [taskModel, setTaskModel] = useState("");

  const project = projects.find((candidate) => candidate.id === pickedProjectId) ?? projects[0];
  const projectId = project?.id ?? "";
  const { groups, preferred, isLoading: isLoadingBranches } = useSourceBranches(project);
  const sourceBranch = hasBranch(groups, pickedSourceBranch) ? pickedSourceBranch : preferred;
  const prefix = useBranchPrefix(project);
  const branchPrefix = prefix && `${prefix}/`;
  const targetBranch = typedTargetBranch ?? suggestTargetBranchName(name, branchPrefix);

  const { mutate, isPending, error } = useMutation({
    mutationFn: () =>
      createWorkspace({
        projectId,
        name: name.trim(),
        sourceBranch,
        targetBranch: resolveTargetBranchForCreate({ workspaceName: name, branchInput: targetBranch, branchPrefix }),
        // Workspaces are always created on this machine's daemon.
        nodeId: sessionStore.getState().daemonId || undefined,
        taskRun: taskPrompt.trim()
          ? { agentKind: "pi", prompt: taskPrompt.trim(), model: taskModel.trim() || undefined }
          : undefined,
      }),
    onSuccess: (workspaceId) => {
      onClose();
      void openNewWorkspace(workspaceId, projectId);
    },
  });

  const isComplete = Boolean(projectId && name.trim() && sourceBranch && targetBranch.trim());

  return {
    projectId,
    setProjectId,
    groups,
    isLoadingBranches,
    sourceBranch,
    setSourceBranch,
    name,
    setName,
    targetBranch,
    setTargetBranch,
    taskPrompt,
    setTaskPrompt,
    taskModel,
    setTaskModel,
    canSubmit: isComplete && !isLoadingBranches && !isPending,
    isCreating: isPending,
    error,
    submit: () => mutate(),
  };
}
