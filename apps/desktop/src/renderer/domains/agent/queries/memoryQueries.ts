import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

/** Which memory to show: the user's, or a project's, or its org's (the daemon finds the org from the project). */
export type MemoryTarget = { scope: "user" } | { scope: "project"; projectId: string };

/** The target as RPC params. */
export function memoryTargetParams(target: MemoryTarget): { scope: string; projectId?: string } {
  return target.scope === "user" ? { scope: "user" } : { scope: target.scope, projectId: target.projectId };
}

/** The query key prefix of everything shown for a target, so a change refreshes all of it. */
export function memoryTargetKey(scope: QueryScope, target: MemoryTarget) {
  return [scope, "memory", target.scope, target.scope === "user" ? "" : target.projectId] as const;
}

/** How many changes the history shows. */
export const MEMORY_HISTORY_LIMIT = 100;

export const memoryQueries = {
  config: (scope: QueryScope) =>
    queryOptions({
      queryKey: [scope, "memory-config"],
      queryFn: async () => {
        const { model } = await daemonClient.call("memory.getConfig");
        return { model };
      },
      networkMode: "always",
    }),
  /** Every linked folder, of the user and of each project, with what its last sync found. */
  folders: (scope: QueryScope) =>
    queryOptions({
      queryKey: [scope, "memory-folders"],
      queryFn: async () => (await daemonClient.call("memory.listFolders")).folders,
      networkMode: "always",
    }),
  entries: (scope: QueryScope, target: MemoryTarget, includeSuperseded: boolean) =>
    queryOptions({
      queryKey: [...memoryTargetKey(scope, target), "entries", includeSuperseded],
      queryFn: () => daemonClient.call("memory.list", { ...memoryTargetParams(target), includeSuperseded }),
      networkMode: "always",
    }),
  history: (scope: QueryScope, target: MemoryTarget) =>
    queryOptions({
      queryKey: [...memoryTargetKey(scope, target), "history"],
      queryFn: () =>
        daemonClient.call("memory.history", { ...memoryTargetParams(target), limit: MEMORY_HISTORY_LIMIT }),
      networkMode: "always",
    }),
};
