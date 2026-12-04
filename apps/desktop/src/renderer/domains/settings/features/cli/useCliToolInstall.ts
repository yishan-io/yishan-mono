import { useQueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { cliToolKeys } from "../../queries/cliToolQueries";

/** The CLI tools the daemon can install and uninstall. */
type ManagedCliToolId = "yishan" | "pi";

/** Installs run npm in the daemon and can take minutes; the default RPC timeout is 30s. */
const INSTALL_TIMEOUT_MS = 6 * 60_000;

/** Installs or uninstalls one CLI tool and puts its new status into the cached list. */
export function useCliToolInstall(toolId: ManagedCliToolId) {
  const queryClient = useQueryClient();
  const queryKey = cliToolKeys.statuses(useQueryScope());
  const mutation = useMutation({
    networkMode: "always",
    mutationFn: (operation: "install" | "uninstall") =>
      daemonClient.call(`cliTools.${operation}`, { toolId }, INSTALL_TIMEOUT_MS),
    onSuccess: ({ status }) => {
      if (!status) return;
      queryClient.setQueryData<(typeof status)[]>(queryKey, (current = []) => [
        ...current.filter((item) => item.toolId !== toolId),
        status,
      ]);
    },
    onError: (error, operation) => console.error(`[useCliToolInstall] Failed to ${operation} ${toolId}`, error),
  });

  return {
    install: () => mutation.mutate("install"),
    uninstall: () => mutation.mutate("uninstall"),
    isInstalling: mutation.isPending && mutation.variables === "install",
    isUninstalling: mutation.isPending && mutation.variables === "uninstall",
    error: mutation.isError ? getErrorMessage(mutation.error) : null,
  };
}
