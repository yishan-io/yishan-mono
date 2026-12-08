import { useQueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { relayKeys, relayQueries } from "../../../queries/relayQueries";

/** Reads the relay status and turns remote access on or off; the daemon connects or disconnects at once. */
export function useRemoteAccess() {
  const scope = useQueryScope();
  const queryClient = useQueryClient();
  const query = useQuery(relayQueries.status(scope));
  const change = useMutation({
    mutationFn: (enabled: boolean) => daemonClient.call("app.setRemoteAccess", { enabled }),
    onSuccess: (status) => queryClient.setQueryData(relayKeys.status(scope), status),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: relayKeys.status(scope) }),
  });

  return {
    status: query.data,
    isLoading: query.isPending,
    isSaving: change.isPending,
    saveError: change.error,
    setRemoteAccess: (enabled: boolean) => change.mutate(enabled),
  };
}
