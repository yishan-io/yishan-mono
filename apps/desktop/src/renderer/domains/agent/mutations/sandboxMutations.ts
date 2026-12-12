import { getPreference, updatePreference } from "@renderer/domains/preferences";
import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import { type ProjectSandboxWriteSettings, sandboxPreference } from "../queries/sandboxPreference";
import { sandboxKeys } from "../queries/sandboxQueries";

/** Changes the write settings of one project, or of all projects without one. */
export async function updateSandboxWrites(
  projectId: string | null,
  change: Partial<ProjectSandboxWriteSettings>,
): Promise<void> {
  const { write, projects } = await getPreference(sandboxPreference);
  if (!projectId) {
    await updatePreference(sandboxPreference, {
      write: { mode: change.mode ?? write.mode, folders: change.folders ?? write.folders },
    });
    return;
  }
  const project = projects[projectId]?.write ?? { mode: undefined, folders: [] };
  await updatePreference(sandboxPreference, {
    projects: { ...projects, [projectId]: { write: { ...project, ...change } } },
  });
}

/** Allows one more folder; one that is allowed already stays once. */
export async function allowSandboxFolder(projectId: string | null, folder: string): Promise<void> {
  const { write, projects } = await getPreference(sandboxPreference);
  const folders = (projectId ? projects[projectId]?.write.folders : write.folders) ?? [];
  if (folders.includes(folder)) return;
  await updateSandboxWrites(projectId, { folders: [...folders, folder] });
}

/** Forgets the recorded writes of one project, or of all. */
export async function clearSandboxWrites(projectId: string | null): Promise<void> {
  await daemonClient.call("sandbox.clearWrites", projectId ? { projectId } : {});
  await rendererQueryClient.invalidateQueries({ queryKey: sandboxKeys.allWrites(getQueryScope()) });
}
