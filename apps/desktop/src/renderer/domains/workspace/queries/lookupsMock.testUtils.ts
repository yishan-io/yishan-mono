import type { ProjectWithWorkspaces, WorkspaceRecord } from "@yishan-io/core/daemon/generated";

/**
 * Builds a stand-in for queries/projectLookups over test-owned data, for tests
 * that mock the projects with their own state. Register it with
 *   vi.mock("<path>/domains/workspace/queries/projectLookups", async () =>
 *     (await import("<path>/domains/workspace/queries/lookupsMock.testUtils"))
 *       .createProjectLookupsMock(() => state.projects, () => state.displayProjectIds));
 * Without visible ids, every project that is not hidden is shown.
 */
export function createProjectLookupsMock(
  readProjects: () => ProjectWithWorkspaces[] | undefined,
  readVisibleIds?: () => string[] | undefined,
) {
  const projects = () => readProjects() ?? [];
  const visibleIds = () =>
    readVisibleIds?.() ??
    projects()
      .filter((project) => !project.hidden)
      .map((project) => project.id);
  const visibleProjects = () => projects().filter((project) => visibleIds().includes(project.id));
  const project = (id: string | null | undefined) => (id ? projects().find((item) => item.id === id) : undefined);
  return {
    getProject: project,
    useProject: project,
    getProjectOfWorkspace: (workspace: { projectId?: string; repoId?: string } | null | undefined) =>
      project(workspace?.projectId ?? workspace?.repoId),
    projectPrimaryWorkspace: (owner: Partial<Pick<ProjectWithWorkspaces, "workspaces">>) =>
      owner.workspaces?.find((workspace) => workspace.kind === "primary"),
    getProjects: projects,
    useProjects: projects,
    getVisibleProjectIds: visibleIds,
    getVisibleProjects: visibleProjects,
    useVisibleProjects: visibleProjects,
    useSelectableProjects: (selectedId?: string | null) =>
      projects().filter((item) => visibleIds().includes(item.id) || item.id === selectedId),
    useIsProjectsLoaded: () => true,
    isGitProject: (candidate: Pick<ProjectWithWorkspaces, "sourceType"> | undefined) =>
      candidate?.sourceType !== "folder",
  };
}

/**
 * Builds a stand-in for queries/workspaceLookups over test-owned data, for
 * tests that mock the workspaces with their own state. Register it with
 *   vi.mock("<path>/domains/workspace/queries/workspaceLookups", async () =>
 *     (await import("<path>/domains/workspace/queries/lookupsMock.testUtils"))
 *       .createWorkspaceLookupsMock(() => state.workspaces));
 */
export function createWorkspaceLookupsMock(readWorkspaces: () => WorkspaceRecord[] | undefined) {
  const workspaces = () => readWorkspaces() ?? [];
  const workspace = (id: string | null | undefined) => (id ? workspaces().find((item) => item.id === id) : undefined);
  return {
    getWorkspaces: workspaces,
    useWorkspaces: workspaces,
    getWorkspace: workspace,
    useWorkspace: workspace,
  };
}
