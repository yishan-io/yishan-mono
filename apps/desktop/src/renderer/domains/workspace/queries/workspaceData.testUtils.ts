import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { isFolderWorkspace } from "../projectRules";
import { projectKeys } from "./projectQueries";
import { toListedFolder, workspaceKeys } from "./workspaceQueries";

/**
 * Test seeding for project data. Writes the cached projects of the current
 * session scope, which the project lookups read. A project seeded without
 * `workspaces` keeps the workspaces already seeded for it.
 *
 * Visibility follows the daemon model: a project is shown unless it is
 * hidden. visibleProjectIds, when given, hides every other project. loaded
 * false leaves the list unloaded.
 */
export type ProjectSeed = Partial<ProjectWithWorkspaces> & {
  id: string;
  /** Shorthand for a primary workspace at this path, when `workspaces` is not given. */
  localPath?: string;
  /** Branch of that primary workspace. */
  defaultBranch?: string;
};

export function seedProjects(
  projects: ProjectSeed[],
  options: { visibleProjectIds?: string[]; loaded?: boolean } = {},
): void {
  const queryKey = projectKeys.listWithWorkspaces(getQueryScope());
  if (options.loaded === false) {
    rendererQueryClient.removeQueries({ queryKey, exact: true });
    return;
  }
  const visible = options.visibleProjectIds ? new Set(options.visibleProjectIds) : undefined;
  const existing = rendererQueryClient.getQueryData<ProjectWithWorkspaces[]>(queryKey) ?? [];
  const seeded = projects.map(({ localPath, defaultBranch, ...project }) =>
    buildProject({
      ...project,
      workspaces:
        project.workspaces ??
        (localPath === undefined
          ? (existing.find((candidate) => candidate.id === project.id)?.workspaces ?? [])
          : localPath === ""
            ? []
            : [
                {
                  id: `${project.id}-primary`,
                  organizationId: "",
                  projectId: project.id,
                  nodeId: "",
                  kind: "primary",
                  name: "local",
                  status: "active",
                  state: "active",
                  localPath,
                  branch: defaultBranch,
                  createdAt: "",
                  updatedAt: "",
                },
              ]),
      ...(visible ? { hidden: !visible.has(project.id) } : {}),
    }),
  );
  rendererQueryClient.setQueryData<ProjectWithWorkspaces[]>(queryKey, seeded);
}

/** A daemon project with defaults for what a test does not care about. */
export function buildProject(overrides: Partial<ProjectWithWorkspaces> & { id: string }): ProjectWithWorkspaces {
  return {
    name: overrides.id,
    taskPrefix: null,
    sourceType: "git",
    icon: "folder",
    color: "#1E66F5",
    setupScript: "",
    postScript: "",
    commands: [],
    contextEnabled: true,
    hidden: false,
    organizationId: "",
    createdAt: "",
    updatedAt: "",
    workspaces: [],
    ...overrides,
  };
}

/** Clears seeded projects. */
export function resetSeededProjects(): void {
  rendererQueryClient.removeQueries({ queryKey: projectKeys.listWithWorkspaces(getQueryScope()), exact: true });
}

/** A daemon workspace row with defaults for what a test does not care about. */
export function buildWorkspace(overrides: Partial<WorkspaceRecord> & { id: string }): WorkspaceRecord {
  return {
    name: "",
    organizationId: "",
    projectId: "",
    nodeId: "",
    kind: "worktree",
    status: "active",
    localPath: "",
    state: "active",
    createdAt: "",
    updatedAt: "",
    ...overrides,
  };
}

/**
 * Test seeding for workspace data. Writes the cached data of the current
 * session scope that the workspace lookups read: project workspaces into
 * their cached projects (a project the test did not seed is added hidden, so
 * its workspaces show), local folders into the folder query.
 */
export function seedWorkspaces(workspaces: Array<Partial<WorkspaceRecord> & { id: string }>): void {
  const scope = getQueryScope();
  const records = workspaces.map((workspace) => buildWorkspace(workspace));
  const folders = records.filter((workspace) => isFolderWorkspace(workspace)).map(toListedFolder);
  const projectWorkspaces = records.filter((workspace) => !isFolderWorkspace(workspace));
  const existing =
    rendererQueryClient.getQueryData<ProjectWithWorkspaces[]>(projectKeys.listWithWorkspaces(scope)) ?? [];
  const projects: ProjectWithWorkspaces[] = existing.map((project) => ({
    ...project,
    workspaces: projectWorkspaces.filter((workspace) => workspace.projectId === project.id),
  }));

  for (const projectId of new Set(projectWorkspaces.map((workspace) => workspace.projectId))) {
    if (projects.some((project) => project.id === projectId)) continue;
    projects.push(
      buildProject({
        id: projectId,
        hidden: true,
        workspaces: projectWorkspaces.filter((workspace) => workspace.projectId === projectId),
      }),
    );
  }
  rendererQueryClient.setQueryData<ProjectWithWorkspaces[]>(projectKeys.listWithWorkspaces(scope), projects);
  rendererQueryClient.setQueryData<WorkspaceRecord[]>(workspaceKeys.localFolders(scope), folders);
}

/** Clears seeded workspaces. */
export function resetSeededWorkspaces(): void {
  seedWorkspaces([]);
}
