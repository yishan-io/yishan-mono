import { Typography } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { relayQueries } from "../../queries/relayQueries";

/** Shows whether the daemon's relay, for remote access, is connected. */
export function RelayStatusRow() {
  const { t } = useTranslation();
  const { data } = useQuery(relayQueries.status(useQueryScope()));
  let state: "unknown" | "disabled" | "connected" | "disconnected" = "unknown";
  if (data) state = !data.enabled ? "disabled" : data.connected ? "connected" : "disconnected";

  return (
    <SettingsControlRow
      title={t("settings.account.relay.title")}
      description={t("settings.account.relay.description")}
      control={
        <Typography variant="body2" title={state === "disconnected" ? data?.lastError : undefined}>
          {t(`settings.account.relay.${state}`)}
        </Typography>
      }
    />
  );
}
