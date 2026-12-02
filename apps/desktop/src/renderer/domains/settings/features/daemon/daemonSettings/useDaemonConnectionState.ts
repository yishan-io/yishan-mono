import { getDesktopHostBridge } from "@renderer/platform/hostBridge";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { daemonInfoKeys, daemonInfoQueries } from "../../../queries/daemonInfoQueries";
import { closeTerminalTabsForDaemonRestart } from "./closeTerminalTabsForDaemonRestart";

/**
 * Daemon info, refresh and restart for the daemon settings view. The info is
 * the shared daemon info query, which the identity runtime also refreshes on
 * every daemon connection.
 */
export function useDaemonConnectionState() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const daemonInfoQuery = useQuery(daemonInfoQueries.info());
  const [isRestarting, setIsRestarting] = useState(false);
  const [restartError, setRestartError] = useState<string | null>(null);
  const [restartSuccessOpen, setRestartSuccessOpen] = useState(false);
  // A restart hides the old info until it succeeds or the info is read again.
  const [isInfoHidden, setIsInfoHidden] = useState(false);

  const restartDaemon = useCallback(async () => {
    setIsRestarting(true);
    setRestartError(null);
    setIsInfoHidden(true);

    try {
      const closeErrors = await closeTerminalTabsForDaemonRestart();
      if (closeErrors.length > 0) {
        setRestartError(t("settings.daemon.restart.terminalCloseFailed"));
        return;
      }

      const result = await getDesktopHostBridge().daemon.restart();
      if (result.success) {
        queryClient.setQueryData(daemonInfoKeys.info(), result.daemonInfo);
        setIsInfoHidden(false);
        setRestartSuccessOpen(true);
        return;
      }
      setRestartError(result.error);
    } catch (error) {
      console.error("[DaemonSettingsView] Failed to restart daemon", error);
      setRestartError(getErrorMessage(error) || t("settings.daemon.restart.failed"));
    } finally {
      setIsRestarting(false);
    }
  }, [queryClient, t]);

  const refreshDaemonInfo = useCallback(async () => {
    setIsInfoHidden(false);
    await daemonInfoQuery.refetch();
  }, [daemonInfoQuery]);

  return {
    daemonInfo: isInfoHidden ? null : (daemonInfoQuery.data ?? null),
    hasLoadError: daemonInfoQuery.isError || restartError !== null,
    isLoading: daemonInfoQuery.isPending,
    isRefreshing: daemonInfoQuery.isRefetching,
    isRestarting,
    refreshDaemonInfo,
    restartDaemon,
    restartError,
    restartSuccessOpen,
    setRestartSuccessOpen,
  };
}
