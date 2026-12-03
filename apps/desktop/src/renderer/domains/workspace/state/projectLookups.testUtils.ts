import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";

/**
 * Builds a stand-in for state/projectLookups over test-owned data, for tests
 * that mock the project store with their own state. Register it with
 *   vi.mock("<path>/domains/workspace/state/projectLookups", async () =>
 *     (await import("<path>/domains/workspace/state/projectLookups.testUtils"))
 *       .createProjectLookupsMock(() => state.projects, () => state.displayProjectIds));
 * Without visible ids, every project that is not hidden is shown.
 */
export function createProjectLookupsMock(
  readProjects: () => ProjectWithWorkspaces[] | undefined,
  readVisibleIds?: () => string[] | undefined,
  readLastUsedExternalAppId: () => string | undefined = () => undefined,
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
    getProjectSnapshot: () => ({ projects: projects(), workspaces: [] }),
    useProjectSnapshot: () => ({ projects: projects(), workspaces: [] }),
    getProject: project,
    useProject: project,
    getProjectOfWorkspace: (workspace: { projectId?: string; repoId?: string } | null | undefined) =>
      project(workspace?.projectId ?? workspace?.repoId),
    getProjects: projects,
    useProjects: projects,
    getVisibleProjectIds: visibleIds,
    getVisibleProjects: visibleProjects,
    useVisibleProjects: visibleProjects,
    useIsProjectsLoaded: () => true,
    getLastUsedExternalAppId: readLastUsedExternalAppId,
    useLastUsedExternalAppId: readLastUsedExternalAppId,
  };
}
