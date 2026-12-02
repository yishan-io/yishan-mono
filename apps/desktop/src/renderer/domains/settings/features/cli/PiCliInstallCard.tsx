import { InstallButton, InstallCard } from "@renderer/ui/settings/InstallCard";
import type { Status } from "@shared/contracts/generated/daemon";
import { isNewerVersion } from "@shared/version/version";
import { useTranslation } from "react-i18next";

type Props = {
  status: Status | null;
  isLoading: boolean;
  isInstalling: boolean;
  error: string | null;
  onInstall: () => void;
};

/** Renders the pi CLI row with PATH detection status and Install/Update actions. */
export function PiCliInstallCard(props: Props) {
  const { t } = useTranslation();
  const { status, isLoading, isInstalling, error, onInstall } = props;
  const isInstalled = Boolean(status?.installed);
  const hasNewerVersion = isNewerVersion(status?.version, status?.latestVersion);
  const latestVersionKnown = status?.latestVersion !== undefined;
  // Up to date requires a known installed version; with an unknown version we
  // fall back to offering an update so the card can never claim a false state.
  const isUpToDate = isInstalled && status?.version !== undefined && latestVersionKnown && !hasNewerVersion;

  const statusLabel = isInstalled
    ? status?.version
      ? `v${status.version}`
      : status?.resolvedPath || t("settings.cli.pi.status.versionUnknown")
    : t("settings.cli.pi.status.notInstalled");

  const buttonLabel = isInstalling
    ? isInstalled
      ? t("settings.cli.pi.update.inProgress")
      : t("settings.cli.pi.install.inProgress")
    : !isInstalled
      ? t("settings.cli.pi.install.action")
      : isUpToDate
        ? t("settings.cli.pi.status.upToDate")
        : t("settings.cli.pi.update.action");

  return (
    <InstallCard
      title={t("settings.cli.pi.title")}
      description={t("settings.cli.pi.description")}
      isLoading={isLoading}
      error={error}
      isInstalled={isInstalled}
      status={statusLabel}
      action={
        <InstallButton busy={isInstalling} disabled={isUpToDate} onClick={onInstall}>
          {buttonLabel}
        </InstallButton>
      }
    />
  );
}
