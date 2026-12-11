import { Box, IconButton, Tooltip, Typography } from "@mui/material";
import { RunStatusIcon } from "@renderer/ui/automation/RunStatusIcon";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import type { Automation, AutomationRun } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { LuRefreshCw } from "react-icons/lu";
import { useAutomationRunsQuery } from "../../hooks/useAutomations";

type Props = {
  automation: Automation;
  selectedRunId: string | null;
  onSelectRun: (runId: string) => void;
};

/** Returns a formatted date string or a dash when the value is absent. */
function formatOptionalDate(isoDate: string | null): string {
  if (!isoDate) {
    return "—";
  }
  return new Date(isoDate).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Returns a short date (Mon DD) or empty string. */
function formatShortDate(isoDate: string | null): string {
  if (!isoDate) {
    return "";
  }
  return new Date(isoDate).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Returns a short time string (HH:MM) or a dash. */
function formatShortTime(isoDate: string | null): string {
  if (!isoDate) {
    return "—";
  }
  return new Date(isoDate).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

type RunSidebarItemProps = {
  run: AutomationRun;
  isSelected: boolean;
  onSelect: (runId: string) => void;
};

/** Renders one run entry in the runs sidebar; selecting it shows the run. A skipped run is muted. */
function RunSidebarItem({ run, isSelected, onSelect }: RunSidebarItemProps) {
  const { t } = useTranslation();
  const isSkipped = run.status === "skipped";
  const occurredAt = run.event.occurredAt;
  return (
    <Box
      component="button"
      type="button"
      aria-pressed={isSelected}
      onClick={() => onSelect(run.id)}
      sx={{
        display: "block",
        width: "100%",
        textAlign: "left",
        font: "inherit",
        color: "inherit",
        border: 0,
        cursor: "pointer",
        px: 1.5,
        py: 1,
        borderBottom: "1px solid",
        borderColor: "divider",
        bgcolor: isSelected ? "action.selected" : "transparent",
        opacity: isSkipped && !isSelected ? 0.6 : 1,
        "&:hover": { bgcolor: isSelected ? "action.selected" : "action.hover" },
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, mb: 0.25 }}>
        <RunStatusIcon status={run.status} size={13} />
        <Typography variant="body2" sx={{ fontWeight: 500 }}>
          {t(`automation.runs.status.${run.status}`)}
        </Typography>
        <Typography variant="caption" sx={{ color: "text.disabled", ml: "auto" }}>
          {t(`automation.event.source.${run.event.source}`, { defaultValue: run.event.source })}
        </Typography>
      </Box>
      <Typography
        variant="caption"
        sx={{
          color: "text.secondary",
          display: "block",
        }}
      >
        {formatShortDate(occurredAt)} {formatShortTime(occurredAt)}
      </Typography>
      {run.finishedAt && run.startedAt ? (
        <Typography
          variant="caption"
          sx={{
            color: "text.disabled",
            display: "block",
          }}
        >
          {Math.round((new Date(run.finishedAt).getTime() - new Date(run.startedAt).getTime()) / 1000)}s
        </Typography>
      ) : null}
      {run.skipReason ? (
        <Typography variant="caption" sx={{ display: "block", mt: 0.25, color: "text.secondary" }}>
          {t(`automation.runs.skipReason.${run.skipReason}`, { defaultValue: run.skipReason })}
        </Typography>
      ) : null}
      {run.errorMessage ? (
        <Typography
          variant="caption"
          color="error"
          sx={{ display: "block", mt: 0.25, wordBreak: "break-word", whiteSpace: "pre-wrap" }}
        >
          {run.errorMessage}
        </Typography>
      ) : null}
    </Box>
  );
}

/** When the schedule fires next; a paused automation has no next run. */
function NextRun({ automation }: { automation: Automation }) {
  const { t } = useTranslation();
  return (
    <Box
      sx={{
        px: 1.5,
        py: 1,
        borderBottom: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
      }}
    >
      <Typography
        variant="caption"
        sx={{
          color: "text.secondary",
          display: "block",
          mb: 0.25,
        }}
      >
        {t("automation.runs.nextRun")}
      </Typography>
      <Typography variant="body2">
        {automation.status === "active" ? formatOptionalDate(automation.nextFireAt) : "—"}
      </Typography>
    </Box>
  );
}

/** Renders the runs history sidebar. */
export function RunsSidebar({ automation, selectedRunId, onSelectRun }: Props) {
  const { t } = useTranslation();

  const runsQuery = useAutomationRunsQuery(automation.id);

  return (
    <Box
      sx={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <Box
        sx={{
          px: 1.5,
          py: 0.75,
          borderBottom: "1px solid",
          borderColor: "divider",
          bgcolor: "background.paper",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {t("automation.runs.title")}
        </Typography>
        <Tooltip title={t("automation.runs.refresh")}>
          <IconButton
            onClick={() => runsQuery.refetch()}
            disabled={runsQuery.isFetching}
            aria-label={t("automation.runs.refresh")}
          >
            <LuRefreshCw size={14} />
          </IconButton>
        </Tooltip>
      </Box>
      <Box sx={{ flex: 1, overflow: "auto" }}>
        {automation.trigger.schedule ? <NextRun automation={automation} /> : null}
        {runsQuery.isLoading ? (
          <CenteredSpinner />
        ) : runsQuery.isError ? (
          <Box sx={{ p: 1.5 }}>
            <Typography variant="caption" color="error">
              {getErrorMessage(runsQuery.error)}
            </Typography>
          </Box>
        ) : runsQuery.data?.length === 0 ? (
          <Box sx={{ p: 1.5 }}>
            <Typography variant="caption" color="textSecondary">
              {t("automation.runs.empty")}
            </Typography>
          </Box>
        ) : (
          runsQuery.data?.map((run) => (
            <RunSidebarItem key={run.id} run={run} isSelected={run.id === selectedRunId} onSelect={onSelectRun} />
          ))
        )}
      </Box>
    </Box>
  );
}
