import { Alert, Box, Button, Paper } from "@mui/material";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";

import { PageHeader } from "@renderer/app/contracts/pageHeader";
import { useQueryScope } from "@renderer/domains/session";
import { useProjects } from "@renderer/domains/workspace";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { LuChartBar } from "react-icons/lu";
import {
  useOverviewModelBreakdown,
  useOverviewTokenUsage,
  useOverviewWorkspaceInsights,
} from "../../hooks/useOverviewData";
import { overviewKeys } from "../../queries/overviewQueries";
import { DailyCostChartView } from "./DailyCostChartView";
import { ModelBreakdownView } from "./ModelBreakdownView";
import { OverviewFiltersView } from "./OverviewFiltersView";
import { OverviewStats } from "./OverviewStats";
import { TokenUsageChartView } from "./TokenUsageChartView";
import { ClosedWorkspacesView, PrimaryWorkspacesView } from "./WorkspaceInsightsView";

type OverviewViewProps = {
  onClose?: () => void;
};

/** Every overview card: flat and outlined, like the settings cards, never a raised paper. */
const panelSx = { borderRadius: 2, p: 2, minWidth: 0 } as const;

export function OverviewView({ onClose }: OverviewViewProps = {}) {
  const { t } = useTranslation();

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
      <PageHeader icon={<LuChartBar size={16} />} title={t("overview.title")} />

      <Box sx={{ flex: 1, overflow: "auto", px: 2, py: 2 }}>
        <OverviewFiltersView projects={projects} />

        {isLoading ? <CenteredSpinner /> : null}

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
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <OverviewStats />
            {/* minmax(0, 1fr): a column never grows past its share for what it holds. */}
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" },
                gap: 2,
              }}
            >
              <Paper variant="outlined" sx={panelSx}>
                <TokenUsageChartView />
              </Paper>
              <Paper variant="outlined" sx={panelSx}>
                <DailyCostChartView />
              </Paper>
            </Box>
            <Paper variant="outlined" sx={panelSx}>
              <ModelBreakdownView />
            </Paper>
            <Paper variant="outlined" sx={panelSx}>
              <ClosedWorkspacesView />
            </Paper>
            <Paper variant="outlined" sx={panelSx}>
              <PrimaryWorkspacesView />
            </Paper>
          </Box>
        ) : null}
      </Box>
    </Box>
  );
}
