import { getRendererPlatform } from "@renderer/platform/platform";
import { useEffect, useMemo } from "react";
import { useCliStatuses } from "../../hooks/useCliStatuses";
import { areRequiredToolsReady, toToolChecks } from "./toolChecks";

/**
 * The setup page's tool checks. Tools are installed and logged in outside the app, so they are detected afresh
 * (past the daemon's cache) when the page opens and whenever the window regains focus.
 */
export function useToolChecks() {
  const { statuses, isLoading, isRefreshing, hasLoadError, recheck } = useCliStatuses();
  const checks = useMemo(() => toToolChecks(statuses, getRendererPlatform()), [statuses]);

  useEffect(() => {
    recheck();
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, [recheck]);

  return {
    checks,
    isRequiredReady: areRequiredToolsReady(checks),
    isChecking: isLoading || isRefreshing,
    hasLoadError,
    recheck,
  };
}
