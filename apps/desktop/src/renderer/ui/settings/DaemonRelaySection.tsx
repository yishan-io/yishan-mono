import { Box, Typography } from "@mui/material";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { StatusIndicator } from "@renderer/ui/common/StatusIndicator";
import type { DaemonInfoResult } from "@shared/contracts/desktopBridge/daemon";
import { useTranslation } from "react-i18next";
import { SettingsCard } from "./SettingsCard";
import { SettingsControlRow } from "./SettingsControlRow";
import { SettingsRows } from "./SettingsRows";
import { SettingsSectionHeader } from "./SettingsSectionHeader";

type DaemonRelaySectionProps = {
  daemonInfo: DaemonInfoResult | null;
  isLoading: boolean;
};

/** Renders relay status details for the daemon. */
export function DaemonRelaySection(props: DaemonRelaySectionProps) {
  const { t } = useTranslation();
  const { daemonInfo, isLoading } = props;
  const relay = daemonInfo?.relay;
  const relayStatusLabel = !relay?.enabled
    ? t("settings.daemon.relay.status.disabled")
    : relay.connected
      ? t("settings.daemon.relay.status.connected")
      : t("settings.daemon.relay.status.disconnected");
  const relayStatusColor = !relay?.enabled ? "disabled" : relay.connected ? "success" : "error";

  return (
    <Box sx={{ mt: 3 }}>
      <SettingsSectionHeader
        title={t("settings.daemon.relay.title")}
        description={t("settings.daemon.relay.description")}
      />
      <SettingsCard>
        {isLoading ? (
          <CenteredSpinner />
        ) : (
          <SettingsRows>
            <SettingsControlRow
              title={t("settings.daemon.relay.rows.status")}
              control={<StatusIndicator label={relayStatusLabel} color={relayStatusColor} />}
            />
            <SettingsControlRow
              title={t("settings.daemon.relay.rows.url")}
              control={
                <Typography variant="body2" sx={{ fontFamily: MONO_FONT_FAMILY }}>
                  {relay?.url || t("settings.daemon.values.unknown")}
                </Typography>
              }
            />
            {relay?.connectedAt ? (
              <SettingsControlRow
                title={t("settings.daemon.relay.rows.connectedAt")}
                control={<Typography variant="body2">{new Date(relay.connectedAt).toLocaleString()}</Typography>}
              />
            ) : null}
            {relay?.lastError ? (
              <SettingsControlRow
                title={t("settings.daemon.relay.rows.lastError")}
                control={
                  <Typography variant="body2" color="error">
                    {relay.lastError}
                  </Typography>
                }
              />
            ) : null}
          </SettingsRows>
        )}
      </SettingsCard>
    </Box>
  );
}
