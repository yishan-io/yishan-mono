import { Box, Typography } from "@mui/material";
import { InsightsTable } from "@renderer/ui/workspace/InsightsTable";
import { useTranslation } from "react-i18next";
import { useOverviewModelBreakdown } from "../../hooks/useOverviewData";
import { formatTokens } from "./tokenFormatting";

const usdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function ModelBreakdownView() {
  const { t } = useTranslation();
  const { data, isPending } = useOverviewModelBreakdown();
  const models = data?.models ?? [];

  if (isPending) {
    return (
      <Box>
        <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600 }}>
          {t("overview.modelBreakdown.title")}
        </Typography>
        <Typography variant="body2" color="textSecondary">
          {t("overview.modelBreakdown.loading")}
        </Typography>
      </Box>
    );
  }

  return (
    <Box>
      <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600 }}>
        {t("overview.modelBreakdown.title")}
      </Typography>
      {models.length === 0 ? (
        <Typography variant="body2" color="textSecondary">
          {t("overview.modelBreakdown.noData")}
        </Typography>
      ) : (
        <InsightsTable
          rows={models}
          getRowId={(model) => model.modelNormalized}
          columns={[
            { label: t("overview.modelBreakdown.model"), mono: true, render: (model) => model.modelNormalized },
            {
              label: t("overview.modelBreakdown.agent"),
              render: (model) => (
                <Box component="span" sx={{ textTransform: "capitalize" }}>
                  {model.agentKind}
                </Box>
              ),
            },
            {
              label: t("overview.modelBreakdown.totalTokens"),
              numeric: true,
              render: (model) => formatTokens(model.totalTokens),
            },
            {
              label: t("overview.modelBreakdown.input"),
              numeric: true,
              render: (model) => formatTokens(model.inputTokens),
            },
            {
              label: t("overview.modelBreakdown.output"),
              numeric: true,
              render: (model) => formatTokens(model.outputTokens),
            },
            {
              label: t("overview.modelBreakdown.cost"),
              numeric: true,
              render: (model) => usdFormatter.format(model.totalCostUsd),
            },
            {
              label: t("overview.modelBreakdown.percentage"),
              numeric: true,
              render: (model) => `${model.percentage.toFixed(1)}%`,
            },
          ]}
        />
      )}
    </Box>
  );
}
