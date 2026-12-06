import { InstallButton, InstallCard } from "@renderer/ui/settings/InstallCard";
import type { Status } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";

type Props = {
  status: Status | null;
  isLoading: boolean;
  isInstalling: boolean;
  isUninstalling: boolean;
  error: string | null;
  onInstall: () => void;
  onUninstall: () => void;
};

/** The app's own command line tool: install, or uninstall when the daemon manages it. */
export function DaemonCliInstallCard(props: Props) {
  const { t } = useTranslation();
  const { status, isLoading, isInstalling, isUninstalling, error, onInstall, onUninstall } = props;
  const isInstalled = Boolean(status?.installed);
  // Only allow uninstalling when the daemon created the managed symlink. If the
  // binary was installed independently (managedInstall === false), it must not be removed.
  const canUninstall = isInstalled && Boolean(status?.managedInstall);
  const statusLabel = isInstalled
    ? status?.resolvedPath || t("settings.daemon.values.unknown")
    : t("settings.daemon.cli.status.notInstalled");

  return (
    <InstallCard
      title={t("settings.daemon.cli.title")}
      description={t("settings.daemon.cli.description")}
      isLoading={isLoading}
      error={error}
      isInstalled={isInstalled}
      status={statusLabel}
      action={
        isInstalled ? (
          <InstallButton color="inherit" busy={isUninstalling} disabled={!canUninstall} onClick={onUninstall}>
            {t(isUninstalling ? "settings.daemon.cli.uninstall.inProgress" : "settings.daemon.cli.uninstall.action")}
          </InstallButton>
        ) : (
          <InstallButton busy={isInstalling} onClick={onInstall}>
            {t(isInstalling ? "settings.daemon.cli.install.inProgress" : "settings.daemon.cli.install.action")}
          </InstallButton>
        )
      }
    />
  );
}
