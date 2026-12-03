import { sessionStore } from "@renderer/domains/session";
import { getProject, projectDefaultBranch, supportsGitFeatures } from "@renderer/domains/workspace";
import { createWorkspace } from "@renderer/domains/workspace";
import type { Task } from "@shared/contracts/generated/daemon";

const workspaceLaunchesInFlight = new Map<string, Promise<string>>();

function toLocalTaskWorkspaceSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function deriveLocalTaskWorkspaceNames(taskKey: string, taskTitle: string): { name: string; branch: string } {
  const titleSlug = toLocalTaskWorkspaceSlug(taskTitle);
  const name = titleSlug ? `${taskKey}-${titleSlug}` : taskKey;
  return { name, branch: `task/${name}` };
}

async function launchWorkspaceForLocalTask(task: Task): Promise<string> {
  if (!task.key) throw new Error("The task has no key yet");

  const projectId = task.projectId?.trim();
  const project = getProject(projectId);
  if (!projectId || !project || !supportsGitFeatures(project.sourceType)) {
    throw new Error("The task belongs to no git project");
  }

  const { name, branch } = deriveLocalTaskWorkspaceNames(task.key, task.title);
  const sourceBranch = projectDefaultBranch(project).trim() || "main";
  const prompt = `Implement this Local Task.\n\nTitle: ${task.title}\n\nDescription:\n${task.description}`;
  return createWorkspace({
    projectId,
    name,
    sourceBranch,
    targetBranch: branch,
    nodeId: sessionStore.getState().daemonId?.trim() || undefined,
    localTaskId: task.id,
    taskRun: { agentKind: "pi", prompt },
  });
}

/** Creates a daemon-linked workspace for a project-owned Local Task, coalescing duplicate launches per task. */
export function createWorkspaceForLocalTask(task: Task): Promise<string> {
  const existingLaunch = workspaceLaunchesInFlight.get(task.id);
  if (existingLaunch) return existingLaunch;

  const launch = launchWorkspaceForLocalTask(task);
  workspaceLaunchesInFlight.set(task.id, launch);
  launch.then(
    () => workspaceLaunchesInFlight.delete(task.id),
    () => workspaceLaunchesInFlight.delete(task.id),
  );
  return launch;
}
