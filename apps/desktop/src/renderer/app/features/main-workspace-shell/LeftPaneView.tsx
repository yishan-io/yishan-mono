import { Alert, Box, Button, CircularProgress, IconButton, Snackbar, Stack, Tooltip, Typography } from "@mui/material";

import { useIsProjectsLoaded, useProjects, useVisibleProjectIds } from "@renderer/domains/workspace";
import { refreshWorkspaceLists } from "@renderer/domains/workspace";
import { getRendererPlatform } from "@renderer/platform/platform";
import { PaneHeader } from "@renderer/ui/components/PaneHeader";
import { PaneToggleButton } from "@renderer/ui/components/PaneToggleButton";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuPanelLeft, LuPlus, LuRefreshCw } from "react-icons/lu";
import { getShortcutDisplayLabelById } from "../../../shortcuts/shortcutDisplay";
import { AppMenuView } from "../app-menu/AppMenuView";
import { ProjectFilterPopoverView } from "../project-workspace-navigator/ProjectFilterPopoverView";
import { WorkspaceNavigatorView } from "../project-workspace-navigator/WorkspaceNavigatorView";
import { LeftPaneOverlayNav } from "./LeftPaneOverlayNav";

type LeftPaneViewProps = {
  onCreateRepository?: () => void;
  onToggleLeftPane?: () => void;
};

/** Renders repo/workspace navigation and top-level left pane chrome. */
export function LeftPaneView({ onCreateRepository, onToggleLeftPane }: LeftPaneViewProps = {}) {
  const { t } = useTranslation();
  const repos = useProjects();
  const displayRepoIds = useVisibleProjectIds() ?? [];
  const isProjectsLoaded = useIsProjectsLoaded();
  const filteredRepos = repos.filter((repo) => displayRepoIds.includes(repo.id));
  const toggleLeftShortcutLabel = getShortcutDisplayLabelById("toggle-left-pane", getRendererPlatform());
  const toggleLeftTooltipLabel = toggleLeftShortcutLabel
    ? t("layout.toggleWithShortcut", {
        label: t("layout.toggleLeftSidebar"),
        shortcut: toggleLeftShortcutLabel,
      })
    : t("layout.toggleLeftSidebar");

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const dismissRefreshError = useCallback(() => setRefreshError(null), []);

  const handleRefreshProjects = useCallback(async () => {
    setRefreshError(null);
    setIsRefreshing(true);
    try {
      await refreshWorkspaceLists();
    } catch (error) {
      setRefreshError(getErrorMessage(error));
    } finally {
      setIsRefreshing(false);
    }
  }, []);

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
      <Snackbar open={refreshError !== null}>
        <Alert severity="error" onClose={dismissRefreshError} closeText={t("common.actions.close")}>
          {t("project.refreshFailed", { message: refreshError })}
        </Alert>
      </Snackbar>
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
      <LeftPaneOverlayNav />
      <Box
        sx={{
          px: 2,
          pt: 1.5,
          pb: 0.75,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
        }}
      >
        <Typography
          variant="caption"
          sx={{
            color: "text.disabled",
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
          }}
        >
          {t("project.list.workspaces")}
        </Typography>
        <Box className="electron-webkit-app-region-no-drag" sx={{ display: "flex", alignItems: "center" }}>
          <Tooltip title={t("project.actions.refresh")}>
            <IconButton
              aria-label={t("project.actions.refresh")}
              onClick={handleRefreshProjects}
              disabled={isRefreshing}
              sx={{
                "@keyframes project-refresh-spin": {
                  from: { transform: "rotate(0deg)" },
                  to: { transform: "rotate(360deg)" },
                },
                ...(isRefreshing && { "& svg": { animation: "project-refresh-spin 1s linear infinite" } }),
              }}
            >
              <LuRefreshCw size={13} />
            </IconButton>
          </Tooltip>
          <ProjectFilterPopoverView />
        </Box>
      </Box>
      <WorkspaceNavigatorView />
      {!isProjectsLoaded ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
          <CircularProgress size={20} />
        </Box>
      ) : filteredRepos.length === 0 ? (
        <Box sx={{ px: 2, pb: 1.5 }}>
          <Typography
            variant="caption"
            sx={{
              color: "text.secondary",
            }}
          >
            {t("project.filter.empty")}
          </Typography>
        </Box>
      ) : null}
      <Box
        sx={{
          mt: "auto",
          display: "flex",
          alignItems: "center",
          borderTop: "1px solid",
          borderColor: "divider",
        }}
      >
        <Button
          variant="outlined"
          startIcon={<LuPlus size={14} />}
          onClick={onCreateRepository}
          aria-label={t("project.actions.addRepository")}
          sx={{
            flex: 1,

            color: "text.secondary",
            bgcolor: "transparent",
            borderRadius: 0,
            border: 0,
            borderRight: "1px solid",
            borderColor: "divider",
            ":hover": {
              bgcolor: "action.hover",
            },
          }}
        >
          {t("project.actions.addRepository")}
        </Button>
        <AppMenuView iconOnly />
      </Box>
    </Box>
  );
}
