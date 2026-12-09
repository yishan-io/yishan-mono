import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { useConnectionStore } from "@/state/connectionStore";
import { type DrawerProject, toDrawerProjects } from "@/workspaces/drawerSections";
import { projectsQueryOptions, terminalSessionsQueryOptions, ysSessionsQueryOptions } from "@/workspaces/queries";
import type { WorkspaceSession } from "@/workspaces/workspaceSessions";

const NO_SESSIONS: WorkspaceSession[] = [];

/** The computer's projects and every session of its workspaces; read while connected, kept while not. */
export function useWorkspaceData(nodeId: string): {
  projects: DrawerProject[] | undefined;
  sessions: WorkspaceSession[];
  error: unknown;
} {
  const enabled = useConnectionStore((state) => state.connectionState === "connected");
  const projects = useQuery({ ...projectsQueryOptions(nodeId), enabled });
  const ys = useQuery({ ...ysSessionsQueryOptions(nodeId), enabled });
  const terminals = useQuery({ ...terminalSessionsQueryOptions(nodeId), enabled });

  const drawerProjects = useMemo(() => (projects.data ? toDrawerProjects(projects.data) : undefined), [projects.data]);
  const sessions = useMemo(
    () => (ys.data || terminals.data ? [...(ys.data ?? []), ...(terminals.data ?? [])] : NO_SESSIONS),
    [ys.data, terminals.data],
  );
  return { projects: drawerProjects, sessions, error: projects.error };
}
