import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

export const CLI_STATUS_TIMEOUT_MS = 15_000;

export const cliToolKeys = {
  statuses: (scope: QueryScope) => [scope, "cli-tool-statuses"] as const,
};

export const cliToolQueries = {
  /** Status of each CLI tool on the daemon's machine. Tools change outside the app, so always re-read. */
  statuses: (scope: QueryScope) =>
    queryOptions({
      queryKey: cliToolKeys.statuses(scope),
      queryFn: () => daemonClient.call("cliTools.listStatuses", {}, CLI_STATUS_TIMEOUT_MS),
      staleTime: 0,
      networkMode: "always",
    }),
};
