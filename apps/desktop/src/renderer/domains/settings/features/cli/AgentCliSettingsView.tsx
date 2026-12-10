import { useCliStatuses } from "../../hooks/useCliStatuses";
import { AgentCLISettingsCard } from "./AgentCLISettingsCard";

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
