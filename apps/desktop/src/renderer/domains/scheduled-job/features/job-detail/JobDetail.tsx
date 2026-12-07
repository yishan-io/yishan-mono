import { Box, Button, IconButton, Tooltip } from "@mui/material";
import { SplitPaneLayout } from "@renderer/ui/common/SplitPaneLayout";
import type { Job } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";
import { LuPause, LuPencil, LuPlay, LuTrash2, LuZap } from "react-icons/lu";

import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { PageHeader } from "@renderer/app/contracts/pageHeader";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { useIsScheduledJobBusy, useScheduledJobRunsQuery } from "../../hooks/useScheduledJobs";
import { JobDialog } from "../job-form/JobDialog";
import { JobFields } from "./JobFields";
import { RunDetail } from "./RunDetail";
import { RunsSidebar } from "./RunsSidebar";
import { useJobDetail } from "./useJobDetail";

type Props = {
  job: Job;
  onBack: () => void;
};

/** Renders the detail view for one scheduled job with a runs history sidebar. */
export function JobDetail({ job, onBack }: Props) {
  const { t } = useTranslation();
  const isPending = useIsScheduledJobBusy(job.id);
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
  } = useJobDetail({ job, onBack });

  const selectedRun = useScheduledJobRunsQuery(job.id).data?.find((run) => run.id === selectedRunId) ?? null;
  useDialogRegistration(isDeleteOpen || selectedRun !== null);

  const primaryAction = job.status === "active" ? "pause" : job.status === "paused" ? "resume" : null;

  return (
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <PageHeader
        title={job.name}
        onBack={onBack}
        backLabel={t("scheduledJob.detail.back")}
        actions={
          <>
            {primaryAction ? (
              <Button
                size="small"
                startIcon={primaryAction === "pause" ? <LuPause /> : <LuPlay />}
                onClick={primaryAction === "pause" ? handlePause : handleResume}
                disabled={isPending}
              >
                {t(`scheduledJob.actions.${primaryAction}`)}
              </Button>
            ) : null}
            <Button size="small" startIcon={<LuZap />} onClick={() => void handleRunNow()} disabled={isPending}>
              {t("scheduledJob.actions.runNow")}
            </Button>
            <Button size="small" startIcon={<LuPencil />} onClick={() => setIsEditOpen(true)}>
              {t("scheduledJob.actions.edit")}
            </Button>
            <Tooltip title={t("scheduledJob.actions.delete")}>
              <IconButton
                onClick={() => setIsDeleteOpen(true)}
                aria-label={t("scheduledJob.actions.delete")}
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
          resizeLabel={t("scheduledJob.runs.resizeLabel")}
          onResizeStart={handleResizeStart}
          onResizeMove={handleResizeMove}
          sideContent={
            <Box sx={{ width: runsPaneWidth, minWidth: runsPaneWidth, height: "100%" }}>
              <RunsSidebar job={job} selectedRunId={selectedRunId} onSelectRun={setSelectedRunId} />
            </Box>
          }
        >
          <JobFields job={job} />
        </SplitPaneLayout>
      </Box>

      {selectedRun ? <RunDetail job={job} run={selectedRun} onClose={() => setSelectedRunId(null)} /> : null}

      <JobDialog job={job} open={isEditOpen} onClose={() => setIsEditOpen(false)} />

      <ConfirmDialog
        open={isDeleteOpen}
        title={t("scheduledJob.delete.title")}
        description={t("scheduledJob.delete.description", { name: job.name })}
        confirmLabel={t("scheduledJob.delete.confirm")}
        confirmColor="error"
        busy={isDeleting}
        onCancel={() => setIsDeleteOpen(false)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </Box>
  );
}
