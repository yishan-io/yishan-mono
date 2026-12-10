import { CLI_STATUS_TIMEOUT_MS, cliToolQueries } from "@renderer/domains/model";
import { useQueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

/** A recheck shows as running at least this long, so a click is visibly answered. */
const RECHECK_MIN_DURATION_MS = 500;

/** Loads the CLI tool statuses; `recheck` makes the daemon detect them again instead of answering from its cache. */
export function useCliStatuses() {
  const queryClient = useQueryClient();
  const options = cliToolQueries.statuses(useQueryScope());
  const query = useQuery(options);
  const recheck = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      const [statuses] = await Promise.all([
        daemonClient.call("cliTools.listStatuses", { refresh: true }, CLI_STATUS_TIMEOUT_MS),
        new Promise((resolve) => setTimeout(resolve, RECHECK_MIN_DURATION_MS)),
      ]);
      return statuses;
    },
    onSuccess: async (statuses) => {
      // A slower cached read must not replace the fresh result.
      await queryClient.cancelQueries({ queryKey: options.queryKey });
      queryClient.setQueryData(options.queryKey, statuses);
    },
  });

  const { mutate } = recheck;
  const runRecheck = useCallback(() => mutate(), [mutate]);

  return {
    statuses: query.data ?? [],
    isLoading: query.isLoading,
    isRefreshing: recheck.isPending,
    hasLoadError: !recheck.isPending && (recheck.isError || query.isError),
    /** Stable across renders, so it can be an effect's dependency. */
    recheck: runRecheck,
  };
}
