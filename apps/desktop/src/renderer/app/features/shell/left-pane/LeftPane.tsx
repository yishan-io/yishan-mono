import { Box, IconButton, Stack, Tooltip, Typography } from "@mui/material";
import { keyframes } from "@mui/material/styles";
import { WorkspaceChangeTotals, WorkspaceGitInfo, WorkspacePullRequestMark } from "@renderer/domains/git";
import { usePreference } from "@renderer/domains/preferences";
import { UsageMonitor, usageMonitorPreference } from "@renderer/domains/subscription-usage";
import {
  CreateProjectDialog,
  NavigatorView,
  ProjectFilter,
  refreshWorkspaceLists,
  useIsProjectsLoaded,
  useVisibleProjects,
} from "@renderer/domains/workspace";
import { getRendererPlatform } from "@renderer/platform/platform";
import { showToast } from "@renderer/toast/toastStore";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { ICON_BUTTON_GAP } from "@renderer/ui/common/iconButtonGroup";
import { PaneHeader } from "@renderer/ui/common/PaneHeader";
import { PaneToggleButton } from "@renderer/ui/common/PaneToggleButton";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuPanelLeft, LuPlus, LuRefreshCw } from "react-icons/lu";
import { getShortcutDisplayLabelById } from "../../../../shortcuts/shortcutDisplay";
import { AppMenu } from "../../app-menu/AppMenu";
import { DaemonVersionWarning } from "./DaemonVersionWarning";
import { OverlayNav } from "./OverlayNav";

const spin = keyframes({ to: { transform: "rotate(360deg)" } });
const REFRESHING_SX = { "& svg": { animation: `${spin} 1s linear infinite` } };

type LeftPaneProps = {
  onToggleLeftPane?: () => void;
};

/** Renders repo/workspace navigation and top-level left pane chrome. */
export function LeftPane({ onToggleLeftPane }: LeftPaneProps = {}) {
  const { t } = useTranslation();
  const projects = useVisibleProjects();
  const isProjectsLoaded = useIsProjectsLoaded();
  const toggleLeftShortcutLabel = getShortcutDisplayLabelById("toggle-left-pane", getRendererPlatform());
  const toggleLeftTooltipLabel = toggleLeftShortcutLabel
    ? t("layout.toggleWithShortcut", {
        label: t("layout.toggleLeftSidebar"),
        shortcut: toggleLeftShortcutLabel,
      })
    : t("layout.toggleLeftSidebar");

  // Switched in Settings; the widget waits for its switch to load, so a hidden one never fetches.
  const usageMonitor = usePreference(usageMonitorPreference);
  const [isCreatingProject, setIsCreatingProject] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefreshProjects = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await refreshWorkspaceLists();
    } catch (error) {
      showToast({ severity: "error", message: t("project.refreshFailed", { message: getErrorMessage(error) }) });
    } finally {
      setIsRefreshing(false);
    }
  }, [t]);

  return (
    <Box
      data-testid="dashboard-left"
      sx={{
        width: "100%",
        minWidth: 0,
        height: "100%",
        display: "flex",
        flexDirection: "column",
        bgcolor: "background.paper",
        overflow: "hidden",
      }}
    >
      <PaneHeader py={0.75}>
        <Box
          className="electron-webkit-app-region-no-drag"
          sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "flex-end", minWidth: 0, pr: 0.5 }}
        />
        <Stack
          direction="row"
          spacing={0.25}
          sx={{
            alignItems: "center",
          }}
        >
          <PaneToggleButton
            tooltipLabel={toggleLeftTooltipLabel}
            ariaLabel={t("layout.toggleLeftSidebar")}
            icon={<LuPanelLeft size={16} />}
            onClick={onToggleLeftPane}
          />
        </Stack>
      </PaneHeader>
      <OverlayNav />
      <Box
        sx={{
          px: 2,
          pt: 2,
          pb: 0.5,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
        }}
      >
        <Typography variant="overline" sx={{ color: "text.disabled" }}>
          {t("project.list.workspaces")}
        </Typography>
        <Box
          className="electron-webkit-app-region-no-drag"
          sx={{ display: "flex", alignItems: "center", gap: ICON_BUTTON_GAP, mr: -0.5 }}
        >
          <Tooltip title={t("project.actions.refresh")}>
            <IconButton
              size="xs"
              aria-label={t("project.actions.refresh")}
              onClick={handleRefreshProjects}
              disabled={isRefreshing}
              sx={isRefreshing ? REFRESHING_SX : undefined}
            >
              <LuRefreshCw size={14} />
            </IconButton>
          </Tooltip>
          <ProjectFilter />
          <Tooltip title={t("project.actions.addRepository")}>
            <IconButton
              size="xs"
              aria-label={t("project.actions.addRepository")}
              onClick={() => setIsCreatingProject(true)}
            >
              <LuPlus size={14} />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>
      {!isProjectsLoaded ? (
        <CenteredSpinner />
      ) : projects.length === 0 ? (
        <Box sx={{ px: 2, py: 1 }}>
          <Typography variant="caption" color="textSecondary">
            {t("project.filter.empty")}
          </Typography>
        </Box>
      ) : null}
      <NavigatorView
        renderGitInfo={(workspace) => <WorkspaceGitInfo workspace={workspace} />}
        renderGitStatus={(workspaceId) => (
          <>
            <WorkspacePullRequestMark workspaceId={workspaceId} />
            <WorkspaceChangeTotals workspaceId={workspaceId} />
          </>
        )}
      />
      <Box sx={{ mt: "auto", display: "flex", alignItems: "center", gap: 1, px: 1, py: 0.75, minWidth: 0 }}>
        <AppMenu iconOnly />
        <Box sx={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 0.5 }}>
          {usageMonitor?.isEnabled ? <UsageMonitor /> : null}
        </Box>
        <DaemonVersionWarning />
      </Box>
      <CreateProjectDialog open={isCreatingProject} onClose={() => setIsCreatingProject(false)} />
    </Box>
  );
}
