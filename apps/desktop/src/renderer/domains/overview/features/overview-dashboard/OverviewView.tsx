import { Alert, Box, Button, CircularProgress, Paper, Typography } from "@mui/material";

import { useWorkspacePaneVisibilityContext } from "@renderer/app/contracts/paneVisibility";
import { useQueryScope } from "@renderer/domains/session";
import { useProjects } from "@renderer/domains/workspace";
import { getRendererPlatform } from "@renderer/platform/platform";
import { PaneHeader } from "@renderer/ui/common/PaneHeader";
import { PaneToggleButton } from "@renderer/ui/common/PaneToggleButton";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { LuChartBar } from "react-icons/lu";
import { getShortcutDisplayLabelById } from "../../../../shortcuts/shortcutDisplay";
import {
  useOverviewModelBreakdown,
  useOverviewTokenUsage,
  useOverviewWorkspaceInsights,
} from "../../hooks/useOverviewData";
import { overviewKeys } from "../../queries/overviewQueries";
import { DailyCostChartView } from "./DailyCostChartView";
import { ModelBreakdownView } from "./ModelBreakdownView";
import { OverviewFiltersView } from "./OverviewFiltersView";
import { TokenUsageChartView } from "./TokenUsageChartView";
import { WorkspaceInsightsView } from "./WorkspaceInsightsView";

type OverviewViewProps = {
  onClose?: () => void;
};

const panelSx = {
  border: 1,
  borderColor: "divider",
  borderRadius: 2,
  bgcolor: "background.paper",
  p: 2,
} as const;

export function OverviewView({ onClose }: OverviewViewProps = {}) {
  const { t } = useTranslation();
  const { leftCollapsed, onToggleLeftPane } = useWorkspacePaneVisibilityContext();
  const toggleLeftShortcutLabel = getShortcutDisplayLabelById("toggle-left-pane", getRendererPlatform());
  const toggleLeftTooltipLabel = t("layout.toggleWithShortcut", {
    label: t("layout.toggleLeftSidebar"),
    shortcut: toggleLeftShortcutLabel,
  });
  const shouldReserveMacInset = getRendererPlatform() === "darwin" && leftCollapsed;

  const projects = useProjects();
  const queryClient = useQueryClient();
  const scope = useQueryScope();
  const queries = [useOverviewTokenUsage(), useOverviewModelBreakdown(), useOverviewWorkspaceInsights()];

  const firstError = queries.find((query) => query.isError)?.error;
  const hasAnyError = firstError !== undefined;
  const isLoading = queries.every((query) => query.isPending);

  const handleRetry = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: overviewKeys.all(scope) });
  }, [queryClient, scope]);

  return (
    <Box
      sx={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        bgcolor: "background.default",
        overflow: "hidden",
      }}
    >
      <PaneHeader justifyContent="space-between" showMacInset={shouldReserveMacInset}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0, flex: 1 }}>
          {leftCollapsed ? (
            <PaneToggleButton
              tooltipLabel={toggleLeftTooltipLabel}
              ariaLabel={t("overview.toggleLeftSidebar")}
              icon={<LuChartBar size={16} />}
              onClick={onToggleLeftPane}
            />
          ) : (
            <LuChartBar size={16} />
          )}
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {t("overview.title")}
          </Typography>
        </Box>
      </PaneHeader>

      <Box sx={{ flex: 1, overflow: "auto", px: 2, py: 2 }}>
        <OverviewFiltersView projects={projects} />

        {isLoading ? (
          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", py: 8 }}>
            <CircularProgress size={24} />
          </Box>
        ) : null}

        {hasAnyError ? (
          <Box sx={{ mb: 2 }}>
            <Alert
              severity="error"
              action={
                <Button size="small" onClick={handleRetry}>
                  {t("overview.retry")}
                </Button>
              }
            >
              {firstError ? getErrorMessage(firstError) : t("overview.loadError")}
            </Alert>
          </Box>
        ) : null}

        {!isLoading && !hasAnyError ? (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" },
                gap: 3,
              }}
            >
              <Paper sx={panelSx}>
                <TokenUsageChartView />
              </Paper>
              <Paper sx={panelSx}>
                <DailyCostChartView />
              </Paper>
            </Box>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" },
                gap: 3,
              }}
            >
              <Paper sx={panelSx}>
                <ModelBreakdownView />
              </Paper>
              <Paper sx={panelSx}>
                <WorkspaceInsightsView />
              </Paper>
            </Box>
          </Box>
        ) : null}
      </Box>
    </Box>
  );
}
