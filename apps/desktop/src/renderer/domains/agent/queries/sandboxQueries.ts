import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

/** The writes change while agents work, and the daemon sends no event for them. */
const WRITES_REFETCH_MS = 5_000;

export const sandboxKeys = {
  status: (scope: QueryScope) => [scope, "sandbox", "status"] as const,
  allWrites: (scope: QueryScope) => [scope, "sandbox", "writes"] as const,
  writes: (scope: QueryScope, projectId: string | null) => [...sandboxKeys.allWrites(scope), projectId] as const,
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
      refetchInterval: WRITES_REFETCH_MS,
      networkMode: "always",
    }),
};
