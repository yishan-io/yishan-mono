import { Box, Button, IconButton, Tooltip } from "@mui/material";
import { SplitPaneLayout } from "@renderer/ui/common/SplitPaneLayout";
import type { Automation } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { LuPause, LuPencil, LuPlay, LuTrash2 } from "react-icons/lu";

import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { PageHeader } from "@renderer/app/contracts/pageHeader";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { useAutomationRunsQuery, useIsAutomationBusy } from "../../hooks/useAutomations";
import { AutomationDialog } from "../automation-form/AutomationDialog";
import { AutomationFields } from "./AutomationFields";
import { RunDetail } from "./RunDetail";
import { RunsSidebar } from "./RunsSidebar";
import { TestMenu } from "./TestMenu";
import { useAutomationDetail } from "./useAutomationDetail";

type Props = {
  automation: Automation;
  onBack: () => void;
};

/** Renders the detail view for one automation with a runs history sidebar. */
export function AutomationDetail({ automation, onBack }: Props) {
  const { t } = useTranslation();
  const isPending = useIsAutomationBusy(automation.id);
  const {
    selectedRunId,
    setSelectedRunId,
    runsPaneWidth,
    isEditOpen,
    isDeleteOpen,
    isDeleting,
    setIsEditOpen,
    setIsDeleteOpen,
    handleResizeStart,
    handleResizeMove,
    handlePause,
    handleResume,
    handleConfirmDelete,
    handleRunNow,
    handleReplay,
  } = useAutomationDetail({ automation, onBack });

  const selectedRun = useAutomationRunsQuery(automation.id).data?.find((run) => run.id === selectedRunId) ?? null;
  useDialogRegistration(isDeleteOpen || selectedRun !== null);

  const primaryAction = automation.status === "active" ? "pause" : automation.status === "paused" ? "resume" : null;

  return (
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <PageHeader
        title={automation.name}
        onBack={onBack}
        backLabel={t("automation.detail.back")}
        actions={
          <>
            {primaryAction ? (
              <Button
                size="small"
                startIcon={primaryAction === "pause" ? <LuPause /> : <LuPlay />}
                onClick={primaryAction === "pause" ? handlePause : handleResume}
                disabled={isPending}
              >
                {t(`automation.actions.${primaryAction}`)}
              </Button>
            ) : null}
            <TestMenu automation={automation} disabled={isPending} onRunNow={handleRunNow} onReplay={handleReplay} />
            <Button size="small" startIcon={<LuPencil />} onClick={() => setIsEditOpen(true)}>
              {t("automation.actions.edit")}
            </Button>
            <Tooltip title={t("automation.actions.delete")}>
              <IconButton
                onClick={() => setIsDeleteOpen(true)}
                aria-label={t("automation.actions.delete")}
                sx={{ "&:hover": { color: "error.main" } }}
              >
                <LuTrash2 size={14} />
              </IconButton>
            </Tooltip>
          </>
        }
      />

      <Box sx={{ flex: 1, overflow: "hidden" }}>
        <SplitPaneLayout
          position="right"
          collapsed={false}
          resizeLabel={t("automation.runs.resizeLabel")}
          onResizeStart={handleResizeStart}
          onResizeMove={handleResizeMove}
          sideContent={
            <Box sx={{ width: runsPaneWidth, minWidth: runsPaneWidth, height: "100%" }}>
              <RunsSidebar automation={automation} selectedRunId={selectedRunId} onSelectRun={setSelectedRunId} />
            </Box>
          }
        >
          <AutomationFields automation={automation} />
        </SplitPaneLayout>
      </Box>

      {selectedRun ? (
        <RunDetail automation={automation} run={selectedRun} onClose={() => setSelectedRunId(null)} />
      ) : null}

      <AutomationDialog automation={automation} open={isEditOpen} onClose={() => setIsEditOpen(false)} />

      <ConfirmDialog
        open={isDeleteOpen}
        title={t("automation.delete.title")}
        description={t("automation.delete.description", { name: automation.name })}
        confirmLabel={t("automation.delete.confirm")}
        confirmColor="error"
        busy={isDeleting}
        onCancel={() => setIsDeleteOpen(false)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </Box>
  );
}
