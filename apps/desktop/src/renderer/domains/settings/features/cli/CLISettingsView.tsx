import { Alert, Box, Button, Typography } from "@mui/material";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { StatusBadge } from "@renderer/ui/common/StatusBadge";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";
import { LuRefreshCw, LuWrench } from "react-icons/lu";
import { SiGithub } from "react-icons/si";
import { useNavigate } from "react-router-dom";
import { useCliStatuses } from "../../hooks/useCliStatuses";
import { DaemonCliInstallCard } from "./DaemonCliInstallCard";
import { useCliToolInstall } from "./useCliToolInstall";

/** Renders the command line tools settings view: the Yishan CLI and GitHub. */
export function CLISettingsView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { statuses, isLoading, isRefreshing, hasLoadError, recheck } = useCliStatuses();
  const yishan = useCliToolInstall("yishan");
  const findStatus = (toolId: string) => statuses.find((status) => status.toolId === toolId);
  const githubStatus = findStatus("github");
  const isStatusPending = isLoading || isRefreshing;

  const githubStatusLabel = isStatusPending
    ? t("settings.cli.status.checking")
    : githubStatus?.installed
      ? githubStatus.authenticated
        ? githubStatus.account
          ? t("settings.cli.github.connectedAs", { username: githubStatus.account })
          : t("settings.cli.status.connected")
        : t("settings.cli.github.notLoggedIn")
      : t("settings.cli.github.notInstalled");

  const githubIsConnected = Boolean(githubStatus?.installed && githubStatus.authenticated);
  const githubVersionLabel = githubStatus?.installed && githubStatus.version ? `v${githubStatus.version}` : null;

  return (
    <Box>
      <SettingsSectionHeader
        title={t("settings.cli.title")}
        description={t("settings.cli.description")}
        action={
          <Box sx={{ display: "inline-flex", gap: 1 }}>
            <Button size="small" variant="text" onClick={() => navigate("/setup")} startIcon={<LuWrench />}>
              {t("settings.cli.actions.openSetup")}
            </Button>
            <Button
              size="small"
              variant="text"
              onClick={recheck}
              loading={isRefreshing || isLoading}
              loadingPosition="start"
              startIcon={<LuRefreshCw />}
            >
              {t("settings.cli.actions.recheckAll")}
            </Button>
          </Box>
        }
      />
      <Box sx={{ mt: 3 }}>
        <DaemonCliInstallCard
          status={findStatus("yishan") ?? null}
          isLoading={isLoading}
          isInstalling={yishan.isInstalling}
          isUninstalling={yishan.isUninstalling}
          error={hasLoadError ? t("settings.cli.loadError") : yishan.error}
          onInstall={yishan.install}
          onUninstall={yishan.uninstall}
        />
      </Box>

      <Box sx={{ mt: 3 }}>
        <SettingsCard>
          {hasLoadError ? <Alert severity="error">{t("settings.cli.loadError")}</Alert> : null}
          <SettingsRows>
            <SettingsControlRow
              title={
                <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
                  <SiGithub size={16} />
                  <Box component="span">{t("settings.cli.github.label")}</Box>
                </Box>
              }
              description={t("settings.cli.github.description")}
              control={
                <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
                  <StatusBadge label={githubStatusLabel} tone={githubIsConnected ? "success" : "neutral"} />
                  {githubVersionLabel ? (
                    <Typography variant="body2" component="span" sx={{ fontFamily: MONO_FONT_FAMILY }}>
                      {githubVersionLabel}
                    </Typography>
                  ) : null}
                </Box>
              }
            />
          </SettingsRows>
        </SettingsCard>
      </Box>
    </Box>
  );
}
