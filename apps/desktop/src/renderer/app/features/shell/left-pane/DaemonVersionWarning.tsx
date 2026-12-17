import { IconButton, Tooltip } from "@mui/material";
import { daemonInfoQueries } from "@renderer/domains/settings";
import { isDaemonVersionOutdated } from "@shared/version/version";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LuTriangleAlert } from "react-icons/lu";
import { useNavigate } from "react-router-dom";

/** A warning icon button at the foot of the sidebar while the daemon is older than the app. */
export function DaemonVersionWarning() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const daemonVersion = useQuery(daemonInfoQueries.info()).data?.version;
  const appVersion = useQuery(daemonInfoQueries.appVersion()).data;
  const isDaemonOutdated = isDaemonVersionOutdated({ daemonVersion, appVersion });

  if (!isDaemonOutdated) {
    return null;
  }

  const tooltipTitle = t("daemon.version.outdatedMessage", {
    daemonVersion: daemonVersion ?? t("settings.daemon.values.unknown"),
    appVersion: appVersion ?? t("settings.daemon.values.unknown"),
  });

  return (
    <Tooltip placement="bottom" title={tooltipTitle}>
      <IconButton color="warning" aria-label={tooltipTitle} onClick={() => navigate("/settings?tab=daemon")}>
        <LuTriangleAlert size={14} />
      </IconButton>
    </Tooltip>
  );
}
