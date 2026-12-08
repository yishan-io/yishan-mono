import { Box } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { DaemonConnectionSection } from "@renderer/ui/settings/DaemonConnectionSection";
import { DaemonControlsSection } from "@renderer/ui/settings/DaemonControlsSection";
import { DaemonRelaySection } from "@renderer/ui/settings/DaemonRelaySection";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DaemonLogDialog } from "./daemonSettings/DaemonLogDialog";
import { useDaemonConnectionState } from "./daemonSettings/useDaemonConnectionState";
import { useDaemonLogDialog } from "./daemonSettings/useDaemonLogDialog";
import { useQuitOnExitSetting } from "./daemonSettings/useQuitOnExitSetting";
import { useRemoteAccess } from "./daemonSettings/useRemoteAccess";

/** Renders one settings panel for inspecting the local daemon connection. */
export function DaemonSettingsView() {
  const { t } = useTranslation();
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const daemonState = useDaemonConnectionState();
  const quitOnExitState = useQuitOnExitSetting();
  const logDialogState = useDaemonLogDialog();
  const remoteAccess = useRemoteAccess();

  useDialogRegistration(isConfirmOpen || logDialogState.isOpen);

  return (
    <Box>
      <DaemonConnectionSection
        daemonInfo={daemonState.daemonInfo}
        isLoading={daemonState.isLoading}
        isRefreshing={daemonState.isRefreshing}
        isRestarting={daemonState.isRestarting}
        hasLoadError={daemonState.hasLoadError}
        onRefresh={daemonState.refreshDaemonInfo}
      />

      <DaemonControlsSection
        restartError={daemonState.restartError}
        isRestarting={daemonState.isRestarting}
        isLoading={daemonState.isLoading}
        quitOnExit={quitOnExitState.quitOnExit}
        isLoadingQuitOnExit={quitOnExitState.isLoading}
        isSavingQuitOnExit={quitOnExitState.isSaving}
        onRestart={() => setIsConfirmOpen(true)}
        onOpenLog={logDialogState.open}
        onQuitOnExitChange={quitOnExitState.setQuitOnExit}
      />

      <DaemonRelaySection
        status={remoteAccess.status}
        isLoading={remoteAccess.isLoading}
        isSaving={remoteAccess.isSaving}
        saveError={remoteAccess.saveError ? getErrorMessage(remoteAccess.saveError) : null}
        onRemoteAccessChange={remoteAccess.setRemoteAccess}
      />

      <ConfirmDialog
        open={isConfirmOpen}
        title={t("settings.daemon.restart.confirmTitle")}
        description={t("settings.daemon.restart.confirmMessage")}
        confirmLabel={t("settings.daemon.restart.action")}
        confirmColor="warning"
        busy={daemonState.isRestarting}
        onCancel={() => setIsConfirmOpen(false)}
        onConfirm={() => {
          setIsConfirmOpen(false);
          void daemonState.restartDaemon();
        }}
      />

      <DaemonLogDialog state={logDialogState} />
    </Box>
  );
}
