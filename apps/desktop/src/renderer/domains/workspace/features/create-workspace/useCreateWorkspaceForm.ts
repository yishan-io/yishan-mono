import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useBranchPrefix } from "../../hooks/useBranchPrefix";
import { createWorkspace } from "../../mutations/workspaceMutations";
import { openNewWorkspace } from "./openNewWorkspace";
import { allBranches } from "./sourceBranches";
import { isCompleteBranch, suggestTargetBranch } from "./targetBranch";
import { useSourceBranches } from "./useSourceBranches";
import { type TaskRunAgent, useTaskRunAgents } from "./useTaskRunAgents";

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
  const [pickedTaskAgent, setTaskAgent] = useState<TaskRunAgent>("ys");
  const taskAgents = useTaskRunAgents();
  // Claude Code stays picked only while its CLI is installed.
  const taskAgent = taskAgents.includes(pickedTaskAgent) ? pickedTaskAgent : "ys";

  const project = projects.find((candidate) => candidate.id === pickedProjectId) ?? projects[0];
  const projectId = project?.id ?? "";
  const { groups, preferred, isLoading: isLoadingBranches } = useSourceBranches(project);
  const sourceBranch = allBranches(groups).includes(pickedSourceBranch) ? pickedSourceBranch : preferred;
  const prefix = useBranchPrefix(project);
  const branchPrefix = prefix && `${prefix}/`;
  const targetBranch = typedTargetBranch ?? suggestTargetBranch(name, branchPrefix);

  const { mutate, isPending, error } = useMutation({
    mutationFn: () =>
      createWorkspace({
        projectId,
        name: name.trim(),
        sourceBranch,
        targetBranch: targetBranch.trim(),
        taskRun: taskPrompt.trim()
          ? {
              agentKind: taskAgent,
              prompt: taskPrompt.trim(),
              model: taskModel.trim() || undefined,
            }
          : undefined,
      }),
    onSuccess: (workspaceId) => {
      onClose();
      void openNewWorkspace(workspaceId, projectId);
    },
  });

  const isComplete = Boolean(projectId && name.trim() && sourceBranch && isCompleteBranch(targetBranch.trim()));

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
    taskAgents,
    taskAgent,
    // Each agent has its own models: another agent starts from its default.
    setTaskAgent: (agent: TaskRunAgent) => {
      setTaskAgent(agent);
      setTaskModel("");
    },
    canSubmit: isComplete && !isLoadingBranches && !isPending,
    isCreating: isPending,
    error,
    submit: () => mutate(),
  };
}
