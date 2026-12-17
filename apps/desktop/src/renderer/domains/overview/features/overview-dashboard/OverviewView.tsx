import { Alert, Box, Button } from "@mui/material";
import { PageHeader } from "@renderer/app/contracts/pageHeader";
import { useQueryScope } from "@renderer/domains/session";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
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
import { MemoryUsageView } from "./MemoryUsageView";
import { ModelBreakdownView } from "./ModelBreakdownView";
import { OverviewFiltersView } from "./OverviewFiltersView";
import { OverviewStats } from "./OverviewStats";
import { TokenUsageChartView } from "./TokenUsageChartView";
import { ClosedWorkspacesView, PrimaryWorkspacesView } from "./WorkspaceInsightsView";

type OverviewViewProps = {
  onClose?: () => void;
};

/** Every overview section after the first: no card, only a thin rule above it and room around it. */
const sectionSx = { borderTop: 1, borderColor: "divider", pt: 2.5, minWidth: 0 } as const;

export function OverviewView(_props: OverviewViewProps = {}) {
  const { t } = useTranslation();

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
      <PageHeader icon={<LuChartBar size={16} />} title={t("overview.title")} actions={<OverviewFiltersView />} />

      <Box sx={{ flex: 1, overflow: "auto", px: 3, py: 2.5 }}>
        <Box sx={{ maxWidth: 1080, mx: "auto", display: "flex", flexDirection: "column", gap: 3 }}>
          {isLoading ? <CenteredSpinner /> : null}

          {hasAnyError ? (
            <Box>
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
              <OverviewStats />
              {/* minmax(0, 1fr): a column never grows past its share for what it holds. */}
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" },
                  columnGap: 4,
                  rowGap: 3,
                  ...sectionSx,
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <TokenUsageChartView />
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <DailyCostChartView />
                </Box>
              </Box>
              <Box sx={sectionSx}>
                <ModelBreakdownView />
              </Box>
              <Box sx={sectionSx}>
                <MemoryUsageView />
              </Box>
              <Box sx={sectionSx}>
                <ClosedWorkspacesView />
              </Box>
              <Box sx={sectionSx}>
                <PrimaryWorkspacesView />
              </Box>
            </Box>
          ) : null}
        </Box>
      </Box>
    </Box>
  );
}
