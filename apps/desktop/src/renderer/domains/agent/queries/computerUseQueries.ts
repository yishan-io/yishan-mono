import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

export const computerUseKeys = {
  status: (scope: QueryScope) => [scope, "computer-use", "status"] as const,
};

/** Turning computer use on downloads open-computer-use (~11 MB) before it answers. */
export const COMPUTER_USE_INSTALL_TIMEOUT_MS = 10 * 60_000;

/**
 * Computer use on the daemon's machine: the setting, the open-computer-use install and its macOS grants.
 * Grants change in System Settings, outside the app, so re-read on focus.
 */
export const computerUseQueries = {
  status: (scope: QueryScope) =>
    queryOptions({
      queryKey: computerUseKeys.status(scope),
      queryFn: () => daemonClient.call("computerUse.status"),
      staleTime: 0,
      refetchOnWindowFocus: true,
      networkMode: "always",
    }),
};
