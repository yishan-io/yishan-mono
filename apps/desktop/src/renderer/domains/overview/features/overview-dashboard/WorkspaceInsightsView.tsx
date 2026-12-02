import { Box, Tab, Tabs, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useOverviewWorkspaceInsights } from "../../hooks/useOverviewData";
import { ClosedTabContent, PrimaryTabContent } from "./WorkspaceInsightsTabContent";

export function WorkspaceInsightsView() {
  const { t } = useTranslation();
  const { data, isPending } = useOverviewWorkspaceInsights();
  const insights = data ?? null;
  const [tab, setTab] = useState<"closed" | "primary">("closed");

  if (isPending) {
    return (
      <Box>
        <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600 }}>
          {t("overview.workspaceInsights.title")}
        </Typography>
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
          }}
        >
          {t("overview.workspaceInsights.loading")}
        </Typography>
      </Box>
    );
  }

  if (!insights) {
    return (
      <Box>
        <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600 }}>
          {t("overview.workspaceInsights.title")}
        </Typography>
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
          }}
        >
          {t("overview.workspaceInsights.noData")}
        </Typography>
      </Box>
    );
  }

  return (
    <Box>
      <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600 }}>
        {t("overview.workspaceInsights.title")}
      </Typography>

      <Tabs value={tab} onChange={(_e, v) => setTab(v)} sx={{ mb: 1.5, minHeight: 36 }}>
        <Tab
          value="closed"
          label={t("overview.workspaceInsights.closedTab")}
          sx={{ minHeight: 36, py: 0.5, textTransform: "none", fontSize: 13 }}
        />
        <Tab
          value="primary"
          label={t("overview.workspaceInsights.primaryTab")}
          sx={{ minHeight: 36, py: 0.5, textTransform: "none", fontSize: 13 }}
        />
      </Tabs>

      {tab === "closed" ? (
        <ClosedTabContent insights={insights} t={t} />
      ) : (
        <PrimaryTabContent insights={insights} t={t} />
      )}
    </Box>
  );
}
