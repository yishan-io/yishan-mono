import { Box, Button } from "@mui/material";

import { useProgressingLocalTaskCount } from "@renderer/domains/local-task";
import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { LuChartBar, LuClock3, LuListTodo } from "react-icons/lu";
import { overlayPanelStore } from "../../state/overlayPanelStore";

/** Renders the overview, tasks, and scheduled-job buttons that toggle overlay panels. */
export function LeftPaneOverlayNav() {
  const { t } = useTranslation();
  const overlayPanel = overlayPanelStore((state) => state.overlayPanel);
  const setOverlayPanel = overlayPanelStore((state) => state.setOverlayPanel);
  const isScheduledJobPanelOpen = overlayPanel === "scheduledJob";
  const isOverviewPanelOpen = overlayPanel === "overview";
  const isTasksPanelOpen = overlayPanel === "tasks";
  const progressingTaskCount = useProgressingLocalTaskCount();

  const handleToggleScheduledJobs = useCallback(() => {
    const willOpen = overlayPanel !== "scheduledJob";
    setOverlayPanel(willOpen ? "scheduledJob" : null);
    if (willOpen) {
      workspaceSelectionStore.getState().activateProject({ projectId: "", workspaceId: "" });
      workspaceSelectionStore.getState().activateWorkspace({ workspaceId: "" });
    }
  }, [overlayPanel, setOverlayPanel]);

  const handleToggleOverview = useCallback(() => {
    const willOpen = overlayPanel !== "overview";
    setOverlayPanel(willOpen ? "overview" : null);
    if (willOpen) {
      workspaceSelectionStore.getState().activateProject({ projectId: "", workspaceId: "" });
      workspaceSelectionStore.getState().activateWorkspace({ workspaceId: "" });
    }
  }, [overlayPanel, setOverlayPanel]);

  const handleToggleTasks = useCallback(() => {
    overlayPanelStore.getState().toggleTaskHub();
  }, []);

  return (
    <>
      <Button
        variant="text"
        startIcon={<LuChartBar size={14} />}
        onClick={handleToggleOverview}
        aria-label={t("overview.title")}
        aria-pressed={isOverviewPanelOpen}
        sx={{
          justifyContent: "flex-start",

          color: isOverviewPanelOpen ? "primary.main" : "text.secondary",
          bgcolor: isOverviewPanelOpen ? "action.selected" : "transparent",
          borderRadius: 0,
          borderBottom: "1px solid",
          borderColor: "divider",
          px: 2,
          py: 0.875,
          flexShrink: 0,
          ":hover": {
            bgcolor: isOverviewPanelOpen ? "action.selected" : "action.hover",
          },
        }}
      >
        {t("overview.title")}
      </Button>
      <Button
        variant="text"
        startIcon={<LuListTodo size={14} />}
        onClick={handleToggleTasks}
        aria-label={t("localTask.progressingCount", { count: progressingTaskCount })}
        aria-pressed={isTasksPanelOpen}
        sx={{
          justifyContent: "flex-start",
          color: isTasksPanelOpen ? "primary.main" : "text.secondary",
          bgcolor: isTasksPanelOpen ? "action.selected" : "transparent",
          borderRadius: 0,
          borderBottom: "1px solid",
          borderColor: "divider",
          px: 2,
          py: 0.875,
          flexShrink: 0,
          ":hover": { bgcolor: isTasksPanelOpen ? "action.selected" : "action.hover" },
        }}
      >
        {t("localTask.title")}
        {progressingTaskCount > 0 ? (
          <Box
            component="span"
            data-testid="local-task-active-count"
            sx={{
              ml: "auto",
              minWidth: 20,
              px: 0.75,
              borderRadius: 10,
              bgcolor: "action.selected",
              color: "text.secondary",
              fontSize: "0.7rem",
              lineHeight: 1.5,
              textAlign: "center",
            }}
          >
            {progressingTaskCount > 99 ? "99+" : progressingTaskCount}
          </Box>
        ) : null}
      </Button>
      <Button
        variant="text"
        startIcon={<LuClock3 size={14} />}
        onClick={handleToggleScheduledJobs}
        aria-label={t("scheduledJob.title")}
        aria-pressed={isScheduledJobPanelOpen}
        sx={{
          justifyContent: "flex-start",

          color: isScheduledJobPanelOpen ? "primary.main" : "text.secondary",
          bgcolor: isScheduledJobPanelOpen ? "action.selected" : "transparent",
          borderRadius: 0,
          borderBottom: "1px solid",
          borderColor: "divider",
          px: 2,
          py: 0.875,
          flexShrink: 0,
          ":hover": {
            bgcolor: isScheduledJobPanelOpen ? "action.selected" : "action.hover",
          },
        }}
      >
        {t("scheduledJob.title")}
      </Button>
    </>
  );
}
