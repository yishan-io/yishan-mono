import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

export const customizeKeys = {
  all: (scope: QueryScope) => [scope, "agent-customize"] as const,
  agents: (scope: QueryScope) => [...customizeKeys.all(scope), "agents"] as const,
  roles: (scope: QueryScope) => [...customizeKeys.all(scope), "roles"] as const,
  extensions: (scope: QueryScope) => [...customizeKeys.all(scope), "extensions"] as const,
  skills: (scope: QueryScope) => [...customizeKeys.all(scope), "skills"] as const,
};

/** What is installed for agents on the daemon's machine. Files there change outside the app, so always re-read. */
export const customizeQueries = {
  agents: (scope: QueryScope) =>
    queryOptions({
      queryKey: customizeKeys.agents(scope),
      queryFn: async () => (await daemonClient.call("customize.agents.list")).agents,
      staleTime: 0,
      networkMode: "always",
    }),
  extensions: (scope: QueryScope) =>
    queryOptions({
      queryKey: customizeKeys.extensions(scope),
      queryFn: async () => (await daemonClient.call("customize.extensions.list")).extensions,
      staleTime: 0,
      networkMode: "always",
    }),
  skills: (scope: QueryScope) =>
    queryOptions({
      queryKey: customizeKeys.skills(scope),
      queryFn: async () => (await daemonClient.call("skill.list")).skills,
      staleTime: 0,
      networkMode: "always",
    }),
  /** The skills a Yishan agent session in a folder loads: the project's, then the user's. */
  sessionSkills: (scope: QueryScope, cwd: string) =>
    queryOptions({
      queryKey: [...customizeKeys.all(scope), "session-skills", cwd],
      queryFn: async () => (await daemonClient.call("agentSession.listSkills", { cwd })).skills,
      staleTime: 0,
      networkMode: "always",
    }),

  skillDetail: (scope: QueryScope, name: string) =>
    queryOptions({
      queryKey: [...customizeKeys.all(scope), "skill-detail", name],
      queryFn: () => daemonClient.call("skill.detail", { name }),
      staleTime: 0,
      networkMode: "always",
    }),
  /** The Yishan agent's subagent roles, and the role files that could not be read. */
  roles: (scope: QueryScope) =>
    queryOptions({
      queryKey: customizeKeys.roles(scope),
      queryFn: () => daemonClient.call("agentSession.listRoles"),
      staleTime: 0,
      networkMode: "always",
    }),
  /** A role's file as its editor opens it: read once per opening, and not changed under the user's edits. */
  roleDetail: (scope: QueryScope, name: string) =>
    queryOptions({
      queryKey: [...customizeKeys.all(scope), "role-detail", name],
      queryFn: () => daemonClient.call("agentSession.roleDetail", { name }),
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: 0,
      networkMode: "always",
    }),
  /** The tools a role may list. */
  roleTools: (scope: QueryScope) =>
    queryOptions({
      queryKey: [...customizeKeys.all(scope), "role-tools"],
      queryFn: async () => (await daemonClient.call("agentSession.listTools")).tools,
      staleTime: Number.POSITIVE_INFINITY,
      networkMode: "always",
    }),
};
