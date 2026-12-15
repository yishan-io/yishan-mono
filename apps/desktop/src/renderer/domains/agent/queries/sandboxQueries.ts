import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

/** The lists change while agents work, and the daemon reports only what it refused by itself. */
const LIST_REFETCH_MS = 5_000;

export const sandboxKeys = {
  status: (scope: QueryScope) => [scope, "sandbox", "status"] as const,
  allWrites: (scope: QueryScope) => [scope, "sandbox", "writes"] as const,
  writes: (scope: QueryScope, projectId: string | null) => [...sandboxKeys.allWrites(scope), projectId] as const,
  chatWrites: (scope: QueryScope, sessionId: string) => [...sandboxKeys.allWrites(scope), "chat", sessionId] as const,
  allDomains: (scope: QueryScope) => [scope, "sandbox", "domains"] as const,
  domains: (scope: QueryScope, projectId: string | null) =>
    [...sandboxKeys.allDomains(scope), "project", projectId] as const,
  chatDomains: (scope: QueryScope, sessionId: string) => [...sandboxKeys.allDomains(scope), "chat", sessionId] as const,
};

export const sandboxQueries = {
  /** Whether the daemon's machine can run the sandbox. */
  status: (scope: QueryScope) =>
    queryOptions({
      queryKey: sandboxKeys.status(scope),
      queryFn: () => daemonClient.call("sandbox.status"),
      staleTime: Number.POSITIVE_INFINITY,
      networkMode: "always",
    }),
  /** The writes outside the allowed folders, of one project or of all. */
  writes: (scope: QueryScope, projectId: string | null) =>
    queryOptions({
      queryKey: sandboxKeys.writes(scope, projectId),
      queryFn: async () => (await daemonClient.call("sandbox.listWrites", projectId ? { projectId } : {})).writes,
      refetchInterval: LIST_REFETCH_MS,
      networkMode: "always",
    }),
  /** The writes of one chat outside the allowed folders; the daemon's event keeps the blocked ones current. */
  chatWrites: (scope: QueryScope, sessionId: string) =>
    queryOptions({
      queryKey: sandboxKeys.chatWrites(scope, sessionId),
      queryFn: async () => (await daemonClient.call("sandbox.listWrites", { sessionId })).writes,
      networkMode: "always",
    }),
  /** The domains agents reached or were refused, of one project or of all. */
  domains: (scope: QueryScope, projectId: string | null) =>
    queryOptions({
      queryKey: sandboxKeys.domains(scope, projectId),
      queryFn: async () => (await daemonClient.call("sandbox.listDomains", projectId ? { projectId } : {})).domains,
      refetchInterval: LIST_REFETCH_MS,
      networkMode: "always",
    }),
  /** The same of one chat; the daemon's event keeps the refused ones current. */
  chatDomains: (scope: QueryScope, sessionId: string) =>
    queryOptions({
      queryKey: sandboxKeys.chatDomains(scope, sessionId),
      queryFn: async () => (await daemonClient.call("sandbox.listDomains", { sessionId })).domains,
      networkMode: "always",
    }),
};
