import { getPreference, updatePreference } from "@renderer/domains/preferences";
import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import {
  type ProjectLimits,
  type SandboxMode,
  type SandboxPart,
  sandboxPreference,
} from "../queries/sandboxPreference";
import { sandboxKeys } from "../queries/sandboxQueries";

const NO_LIMITS: ProjectLimits = {
  write: { mode: undefined, folders: [] },
  network: { mode: undefined, domains: [] },
};

/** Changes the write or the network settings of one project, or of all projects without one. */
async function updateLimits<Part extends SandboxPart>(
  projectId: string | null,
  part: Part,
  change: Partial<ProjectLimits[Part]>,
): Promise<void> {
  const settings = await getPreference(sandboxPreference);
  if (!projectId) {
    const mode = change.mode ?? settings[part].mode;
    await updatePreference(sandboxPreference, { [part]: { ...settings[part], ...change, mode } });
    return;
  }
  const project = settings.projects[projectId] ?? NO_LIMITS;
  await updatePreference(sandboxPreference, {
    projects: { ...settings.projects, [projectId]: { ...project, [part]: { ...project[part], ...change } } },
  });
}

/** Changes a mode; undefined lets a project use the one of all projects. */
export function setSandboxMode(projectId: string | null, part: SandboxPart, mode?: SandboxMode): Promise<void> {
  return updateLimits(projectId, part, { mode });
}

/** Lets a project follow the settings of all projects again, for writes and the network. */
export async function resetProjectLimits(projectId: string): Promise<void> {
  const { projects } = await getPreference(sandboxPreference);
  const { [projectId]: _reset, ...others } = projects;
  await updatePreference(sandboxPreference, { projects: others });
}

/** Allows one more folder; one that is allowed already stays once. */
export async function allowSandboxFolder(projectId: string | null, folder: string): Promise<void> {
  const { write, projects } = await getPreference(sandboxPreference);
  const folders = (projectId ? projects[projectId]?.write.folders : write.folders) ?? [];
  if (!folders.includes(folder)) await setSandboxFolders(projectId, [...folders, folder]);
}

export function setSandboxFolders(projectId: string | null, folders: string[]): Promise<void> {
  return updateLimits(projectId, "write", { folders });
}

/** Allows one more domain, from the next connection on; one that is allowed already stays once. */
export async function allowSandboxDomain(projectId: string | null, domain: string): Promise<void> {
  const { network, projects } = await getPreference(sandboxPreference);
  const domains = (projectId ? projects[projectId]?.network.domains : network.domains) ?? [];
  if (!domains.includes(domain)) await setSandboxDomains(projectId, [...domains, domain]);
}

export function setSandboxDomains(projectId: string | null, domains: string[]): Promise<void> {
  return updateLimits(projectId, "network", { domains });
}

/** Forgets the recorded writes of one project, or of all. */
export async function clearSandboxWrites(projectId: string | null): Promise<void> {
  await daemonClient.call("sandbox.clearWrites", projectId ? { projectId } : {});
  await rendererQueryClient.invalidateQueries({ queryKey: sandboxKeys.allWrites(getQueryScope()) });
}

/** Forgets the reached and refused domains of one project, or of all. */
export async function clearSandboxDomains(projectId: string | null): Promise<void> {
  await daemonClient.call("sandbox.clearDomains", projectId ? { projectId } : {});
  await rendererQueryClient.invalidateQueries({ queryKey: sandboxKeys.allDomains(getQueryScope()) });
}

/** Takes a refused domain out of its chat without allowing it. */
export async function dismissBlockedDomain(sessionId: string, domain: string): Promise<void> {
  await daemonClient.call("sandbox.dismissDomain", { sessionId, domain });
  await rendererQueryClient.invalidateQueries({ queryKey: sandboxKeys.chatDomains(getQueryScope(), sessionId) });
}

/** Takes a blocked folder out of its chat without allowing it. */
export async function dismissBlockedWrite(sessionId: string, folder: string): Promise<void> {
  await daemonClient.call("sandbox.dismissWrite", { sessionId, folder });
  await rendererQueryClient.invalidateQueries({ queryKey: sandboxKeys.chatWrites(getQueryScope(), sessionId) });
}
