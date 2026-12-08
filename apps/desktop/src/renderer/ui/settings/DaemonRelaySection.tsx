import { Box, Typography } from "@mui/material";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { StatusIndicator, type StatusIndicatorColor } from "@renderer/ui/common/StatusIndicator";
import type { ConnectionStatus } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";
import { SettingsCard } from "./SettingsCard";
import { SettingsControlRow } from "./SettingsControlRow";
import { SettingsRows } from "./SettingsRows";
import { SettingsSectionHeader } from "./SettingsSectionHeader";
import { SettingsToggleRow } from "./SettingsToggleRow";

type DaemonRelaySectionProps = {
  status: ConnectionStatus | undefined;
  isLoading: boolean;
  isSaving: boolean;
  saveError: string | null;
  onRemoteAccessChange: (enabled: boolean) => void;
};

/** The status key and dot color for each relay state the daemon reports. */
function relayStatusView(status: ConnectionStatus | undefined): { key: string; color: StatusIndicatorColor } {
  switch (status?.state) {
    case "connected":
      return { key: "connected", color: "success" };
    case "connecting":
      return status.lastError ? { key: "cannotConnect", color: "error" } : { key: "connecting", color: "info" };
    case "signedOut":
      return { key: "signedOut", color: "warning" };
    case "off":
      return { key: "off", color: "disabled" };
    default:
      return { key: "disabled", color: "disabled" };
  }
}

/** Renders the remote access switch and the daemon's relay connection status. */
export function DaemonRelaySection(props: DaemonRelaySectionProps) {
  const { t } = useTranslation();
  const { status, isLoading, isSaving, saveError, onRemoteAccessChange } = props;
  const view = relayStatusView(status);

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
            <SettingsToggleRow
              title={t("settings.daemon.relay.rows.remoteAccess")}
              description={t("settings.daemon.relay.rows.remoteAccessDescription")}
              checked={status?.remoteAccess ?? false}
              disabled={!status?.enabled || isSaving}
              onChange={onRemoteAccessChange}
            />
            {saveError ? (
              <Typography variant="body2" color="error">
                {saveError}
              </Typography>
            ) : null}
            <SettingsControlRow
              title={t("settings.daemon.relay.rows.status")}
              control={<StatusIndicator label={t(`settings.daemon.relay.status.${view.key}`)} color={view.color} />}
            />
            <SettingsControlRow
              title={t("settings.daemon.relay.rows.url")}
              control={
                <Typography variant="body2" sx={{ fontFamily: MONO_FONT_FAMILY }}>
                  {status?.url || t("settings.daemon.values.unknown")}
                </Typography>
              }
            />
            {status?.connectedAt ? (
              <SettingsControlRow
                title={t("settings.daemon.relay.rows.connectedAt")}
                control={<Typography variant="body2">{new Date(status.connectedAt).toLocaleString()}</Typography>}
              />
            ) : null}
            {status?.lastError ? (
              <SettingsControlRow
                title={t("settings.daemon.relay.rows.lastError")}
                control={
                  <Typography variant="body2" color="error">
                    {status.lastError}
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
