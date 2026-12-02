import { Alert, Box, Typography } from "@mui/material";
import { AGENT_KINDS_WITH_DEDICATED_SETTINGS_SECTION } from "@renderer/domains/agent";
import { AgentIcon } from "@renderer/ui/agent/AgentIcon";
import { AGENT_SETTINGS_LABEL_KEY_BY_KIND } from "@renderer/ui/agent/agentIconPresentation";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import type { Status } from "@shared/contracts/generated/daemon";
import { AGENT_KINDS, type AgentKind } from "@yishan-io/core";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

type AgentCLISettingsCardProps = {
  statuses: Status[];
  isLoading: boolean;
  isRefreshing: boolean;
  hasLoadError: boolean;
};

/** Renders the "other agents" section of the CLI page with detected agent versions. */
export function AgentCLISettingsCard({ statuses, isLoading, isRefreshing, hasLoadError }: AgentCLISettingsCardProps) {
  const { t } = useTranslation();

  const statusByToolID = useMemo(() => {
    const nextMap = new Map<string, Status>();
    for (const status of statuses) {
      nextMap.set(status.toolId, status);
    }
    return nextMap;
  }, [statuses]);

  // Only agents actually detected on this machine are listed; pi has its own
  // dedicated section above.
  const visibleAgentKinds = AGENT_KINDS.filter(
    (agentKind) =>
      !AGENT_KINDS_WITH_DEDICATED_SETTINGS_SECTION.has(agentKind) && statusByToolID.get(agentKind)?.installed === true,
  );

  const isStatusPending = isLoading || isRefreshing;

  return (
    <Box data-testid="agent-settings-panel">
      <SettingsSectionHeader title={t("settings.cli.agentsTitle")} description={t("settings.agents.description")} />
      <SettingsCard>
        {hasLoadError ? <Alert severity="error">{t("settings.agents.loadError")}</Alert> : null}
        <SettingsRows>
          {visibleAgentKinds.length === 0 ? (
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {isStatusPending ? t("settings.agents.status.checking") : t("settings.agents.noneDetected")}
            </Typography>
          ) : (
            visibleAgentKinds.map((agentKind) => {
              const status = statusByToolID.get(agentKind);
              const version = status?.version;
              const label = version ? `v${version}` : t("settings.agents.status.versionUnknown");

              return (
                <Box key={agentKind} sx={{ py: 1 }}>
                  <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
                      <AgentIcon agentKind={agentKind as AgentKind} context="settingsRow" decorative />
                      <Box component="span" sx={{ typography: "body2" }}>
                        {t(AGENT_SETTINGS_LABEL_KEY_BY_KIND[agentKind as AgentKind])}
                      </Box>
                    </Box>
                    <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.75 }}>
                      <Box
                        sx={{
                          width: 7,
                          height: 7,
                          borderRadius: "50%",
                          flexShrink: 0,
                          bgcolor: "success.main",
                        }}
                      />
                      <Box component="span" sx={{ typography: "body2", color: "text.secondary", whiteSpace: "nowrap" }}>
                        {label}
                      </Box>
                    </Box>
                  </Box>
                </Box>
              );
            })
          )}
        </SettingsRows>
      </SettingsCard>
    </Box>
  );
}
