import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { projectKeys } from "../queries/projectKeys";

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
