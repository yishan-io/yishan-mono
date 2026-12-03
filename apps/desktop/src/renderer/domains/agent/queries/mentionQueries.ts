import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

const MAX_RESULTS = 50;

export const mentionQueries = {
  /** The workspace's files and folders that match what was typed after @. */
  files: (scope: QueryScope, workspaceId: string, query: string) =>
    queryOptions({
      queryKey: [scope, "file-mentions", workspaceId, query],
      queryFn: () =>
        daemonClient.call("file.search", { workspaceId, query, limit: MAX_RESULTS, includeDirectories: true }),
      staleTime: 0,
      retry: false,
      networkMode: "always",
    }),
};
