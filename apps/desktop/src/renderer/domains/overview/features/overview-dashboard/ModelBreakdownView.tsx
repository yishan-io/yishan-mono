import { Box, Typography } from "@mui/material";
import { AGENT_SETTINGS_LABEL_KEY_BY_KIND } from "@renderer/ui/agent/agentIconPresentation";
import { InsightsTable } from "@renderer/ui/workspace/InsightsTable";
import { isAgentKind } from "@yishan-io/core";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useOverviewModelBreakdown } from "../../hooks/useOverviewData";
import { SECTION_TITLE_SX } from "./sectionTitle";
import { formatTokens } from "./tokenFormatting";

const usdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** The agent's display name; a kind this version does not know shows as it is stored. */
function agentLabel(t: TFunction, agentKind: string): string {
  if (agentKind === "ys") return t("overview.modelBreakdown.yishanAgent");
  return isAgentKind(agentKind) ? t(AGENT_SETTINGS_LABEL_KEY_BY_KIND[agentKind]) : agentKind;
}

export function ModelBreakdownView() {
  const { t } = useTranslation();
  const { data, isPending } = useOverviewModelBreakdown();
  const models = data?.models ?? [];

  if (isPending) {
    return (
      <Box>
        <Typography variant="overline" component="h3" sx={SECTION_TITLE_SX}>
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
      <Typography variant="overline" component="h3" sx={SECTION_TITLE_SX}>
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
              render: (model) => agentLabel(t, model.agentKind),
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
