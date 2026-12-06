import { AgentCLISettingsCard } from "./AgentCLISettingsCard";
import { useCliStatuses } from "./useCliStatuses";

/** The Agent CLIs settings page: the other agents' CLIs found on this machine. */
export function AgentCliSettingsView() {
  const { statuses, isLoading, isRefreshing, hasLoadError } = useCliStatuses();
  return (
    <AgentCLISettingsCard
      statuses={statuses}
      isLoading={isLoading}
      isRefreshing={isRefreshing}
      hasLoadError={hasLoadError}
    />
  );
}
