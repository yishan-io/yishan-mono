import { Alert, Box, Button, Chip, CircularProgress, Typography } from "@mui/material";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";
import { BiLogoGithub } from "react-icons/bi";
import { LuRefreshCw } from "react-icons/lu";
import { AgentCLISettingsCard } from "./AgentCLISettingsCard";
import { DaemonCliInstallCard } from "./DaemonCliInstallCard";
import { PiCliInstallCard } from "./PiCliInstallCard";
import { useCliStatuses } from "./useCliStatuses";
import { useCliToolInstall } from "./useCliToolInstall";

/** Renders the CLI settings view: supported CLIs (Yishan, Pi, GitHub) and agents. */
export function CLISettingsView() {
  const { t } = useTranslation();
  const { statuses, isLoading, isRefreshing, hasLoadError, recheck } = useCliStatuses();
  const pi = useCliToolInstall("pi");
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
  const githubStatusColor = isStatusPending ? "default" : githubIsConnected ? "success" : "default";
  const githubStatusVariant = isStatusPending ? "outlined" : githubIsConnected ? "filled" : "outlined";
  const githubVersionLabel = githubStatus?.installed && githubStatus.version ? `v${githubStatus.version}` : null;

  return (
    <Box>
      <SettingsSectionHeader
        title={t("settings.cli.title")}
        description={t("settings.cli.description")}
        action={
          <Button
            size="small"
            variant="text"
            onClick={recheck}
            disabled={isRefreshing}
            startIcon={isRefreshing || isLoading ? <CircularProgress size={14} /> : <LuRefreshCw />}
          >
            {t("settings.cli.actions.recheckAll")}
          </Button>
        }
      />
      <Box sx={{ mt: 3 }}>
        <PiCliInstallCard
          status={findStatus("pi") ?? null}
          isLoading={isLoading}
          isInstalling={pi.isInstalling}
          error={hasLoadError ? t("settings.cli.loadError") : pi.error}
          onInstall={pi.install}
        />
      </Box>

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
                  <BiLogoGithub size={18} />
                  <Box component="span">{t("settings.cli.github.label")}</Box>
                </Box>
              }
              description={t("settings.cli.github.description")}
              control={
                <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
                  <Chip
                    size="small"
                    label={githubStatusLabel}
                    color={githubStatusColor}
                    variant={githubStatusVariant}
                  />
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

      <Box sx={{ mt: 3 }}>
        <AgentCLISettingsCard
          statuses={statuses}
          isLoading={isLoading}
          isRefreshing={isRefreshing}
          hasLoadError={hasLoadError}
        />
      </Box>
    </Box>
  );
}
