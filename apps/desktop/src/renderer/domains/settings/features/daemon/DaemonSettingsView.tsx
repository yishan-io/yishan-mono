import { Box } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { DaemonConnectionSection } from "@renderer/ui/settings/DaemonConnectionSection";
import { DaemonControlsSection } from "@renderer/ui/settings/DaemonControlsSection";
import { DaemonRelaySection } from "@renderer/ui/settings/DaemonRelaySection";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DaemonLogDialog } from "./daemonSettings/DaemonLogDialog";
import { useDaemonConnectionState } from "./daemonSettings/useDaemonConnectionState";
import { useDaemonLogDialog } from "./daemonSettings/useDaemonLogDialog";
import { useQuitOnExitSetting } from "./daemonSettings/useQuitOnExitSetting";

/** Remote access through the relay is not offered yet, so its status stays hidden until it is. */
const SHOW_RELAY_STATUS = false;

/** Renders one settings panel for inspecting the local daemon connection. */
export function DaemonSettingsView() {
  const { t } = useTranslation();
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const daemonState = useDaemonConnectionState();
  const quitOnExitState = useQuitOnExitSetting();
  const logDialogState = useDaemonLogDialog();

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

      {SHOW_RELAY_STATUS ? (
        <DaemonRelaySection daemonInfo={daemonState.daemonInfo} isLoading={daemonState.isLoading} />
      ) : null}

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
