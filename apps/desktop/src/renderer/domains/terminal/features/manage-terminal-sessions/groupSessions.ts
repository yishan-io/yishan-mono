import type { SessionSummary } from "@shared/contracts/generated/daemon";

export type SessionGroup = {
  projectName: string;
  sessions: Array<{ session: SessionSummary; workspaceName: string }>;
};

/** Groups sessions by their project's name, both in a stable order. */
export function groupSessionsByProject(
  sessions: readonly SessionSummary[],
  context: {
    projects: ReadonlyArray<{ id: string; name: string }>;
    workspaces: ReadonlyArray<{ id: string; name: string; projectId: string }>;
    unknownWorkspace: string;
    unknownProject: string;
  },
): SessionGroup[] {
  const groups = new Map<string, SessionGroup>();
  for (const session of [...sessions].sort((a, b) => a.sessionId.localeCompare(b.sessionId))) {
    const workspace = context.workspaces.find(({ id }) => id === session.workspaceId);
    const project = context.projects.find(({ id }) => id === workspace?.projectId);
    const projectName = project?.name ?? context.unknownProject;
    const group = groups.get(projectName) ?? { projectName, sessions: [] };
    group.sessions.push({ session, workspaceName: workspace?.name ?? context.unknownWorkspace });
    groups.set(projectName, group);
  }
  return [...groups.values()].sort((a, b) => a.projectName.localeCompare(b.projectName));
}
