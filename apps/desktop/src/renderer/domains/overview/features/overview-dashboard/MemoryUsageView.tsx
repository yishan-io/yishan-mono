import { Box, Typography } from "@mui/material";
import { InsightsTable } from "@renderer/ui/workspace/InsightsTable";
import type { TFunction } from "i18next";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useOverviewMemoryUsage } from "../../hooks/useOverviewData";
import { agentLabel } from "./agentLabel";
import { type MemoryUsageRow, memoryUsageRows } from "./memoryUsageRows";
import { SECTION_TITLE_SX } from "./sectionTitle";
import { formatTokens } from "./tokenFormatting";

const weekFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

const EMPTY = "–";

function tokens(value: number | null): string {
  return value === null ? EMPTY : formatTokens(Math.round(value));
}

function decimal(value: number | null): string {
  return value === null ? EMPTY : value.toFixed(1);
}

function percent(value: number | null): string {
  return value === null ? EMPTY : `${Math.round(value * 100)}%`;
}

function memoryColumns(t: TFunction) {
  const column = (key: string, render: (row: MemoryUsageRow) => string, numeric = true) => ({
    label: t(`overview.memory.${key}`),
    numeric,
    render,
  });
  return [
    column("week", (row) => weekFormatter.format(new Date(row.weekStartUtc)), false),
    column("agent", (row) => agentLabel(t, row.agent), false),
    column("sessions", (row) => String(row.sessions)),
    column("injected", (row) => tokens(row.injectedTokens)),
    column("personal", (row) => tokens(row.userTokens)),
    column("project", (row) => tokens(row.projectTokens)),
    column("leftOut", (row) => decimal(row.entriesOmitted)),
    column("callsPerSession", (row) => decimal(row.toolCallsPerSession)),
    column("zeroHit", (row) => percent(row.zeroHitShare)),
    column("searchThenRead", (row) => percent(row.searchThenReadShare)),
    column("saves", (row) => String(row.saves)),
  ];
}

/** Weekly memory use: what session starts injected, and how the agents used the memory tools. */
export function MemoryUsageView() {
  const { t } = useTranslation();
  const { data, isPending } = useOverviewMemoryUsage();
  const rows = useMemo(() => memoryUsageRows(data?.weeks ?? []), [data]);

  return (
    <Box>
      <Box sx={{ display: "flex", alignItems: "baseline", gap: 1.5, mb: 1, flexWrap: "wrap" }}>
        <Typography variant="overline" component="h3" sx={{ ...SECTION_TITLE_SX, mb: 0 }}>
          {t("overview.memory.title")}
        </Typography>
        <Typography variant="caption" color="textSecondary">
          {t("overview.memory.summary")}
        </Typography>
      </Box>
      {rows.length === 0 ? (
        <Typography variant="body2" color="textSecondary">
          {isPending ? t("overview.memory.loading") : t("overview.memory.noData")}
        </Typography>
      ) : (
        <Box sx={{ overflowX: "auto" }}>
          <InsightsTable rows={rows} getRowId={(row) => row.id} columns={memoryColumns(t)} />
        </Box>
      )}
    </Box>
  );
}
