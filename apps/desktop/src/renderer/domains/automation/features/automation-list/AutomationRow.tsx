import { Box, CircularProgress, IconButton, Tooltip, Typography } from "@mui/material";
import { useProject } from "@renderer/domains/workspace";
import { AutomationStatusIndicator } from "@renderer/ui/automation/AutomationStatusIndicator";
import { RunStatusIcon } from "@renderer/ui/automation/RunStatusIcon";
import { ProjectLabel } from "@renderer/ui/project/ProjectLabel";
import type { Automation } from "@yishan-io/core/daemon/generated";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { LuPause, LuPlay } from "react-icons/lu";
import { useAutomationActions, useIsAutomationBusy } from "../../hooks/useAutomations";
import { describeAction, triggerTypeLabel } from "../../triggers/triggerDisplay";

type Props = {
  automation: Automation;
  onOpenDetails?: (automationId: string) => void;
};

/** Returns a formatted date string or a dash when the value is absent. */
function formatOptionalDate(isoDate: string | null): string {
  if (!isoDate) {
    return "—";
  }
  return new Date(isoDate).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const tdSx = {
  px: 1.5,
  py: 1,
  verticalAlign: "middle",
  borderBottom: "1px solid",
  borderColor: "divider",
  whiteSpace: "nowrap" as const,
} as const;

/** Renders one automation as a <tr> inside the automations table. */
export function AutomationRow({ automation, onOpenDetails }: Props) {
  const { t } = useTranslation();
  const isPending = useIsAutomationBusy(automation.id);
  const { pause, resume } = useAutomationActions(automation.id);
  const project = useProject(automation.projectId);
  const schedule = automation.trigger.schedule;
  const lastRun = automation.lastRun;

  const handlePause = useCallback(() => {
    pause.mutate();
  }, [pause.mutate]);

  const handleResume = useCallback(() => {
    resume.mutate();
  }, [resume.mutate]);

  const handleOpenDetails = useCallback(() => {
    onOpenDetails?.(automation.id);
  }, [onOpenDetails, automation.id]);

  const canPause = automation.status === "active" && !isPending;
  const canResume = automation.status === "paused" && !isPending;

  return (
    <Box
      component="tr"
      sx={{
        "&:hover": { bgcolor: "action.hover" },
        // Pause and resume are rare: they show on the row under the pointer or keyboard focus.
        "& .automation-row-action": { opacity: 0 },
        "&:hover .automation-row-action, &:focus-within .automation-row-action": { opacity: 1 },
        cursor: onOpenDetails ? "pointer" : "default",
      }}
      onClick={onOpenDetails ? handleOpenDetails : undefined}
    >
      {/* Name */}
      <Box component="td" sx={tdSx}>
        <Typography variant="body2" sx={{ fontWeight: 500 }}>
          {automation.name}
        </Typography>
        <Typography variant="caption" color="textDisabled" sx={{ display: "block" }}>
          {describeAction(automation.action, t)}
        </Typography>
      </Box>
      {/* Project */}
      <Box component="td" sx={tdSx}>
        {project ? (
          <ProjectLabel name={project.name} icon={project.icon} color={project.color} textColor="textSecondary" />
        ) : (
          <Typography variant="body2" color="textDisabled">
            —
          </Typography>
        )}
      </Box>
      {/* Trigger */}
      <Box component="td" sx={tdSx}>
        <Typography variant="body2" color="textSecondary">
          {schedule ? schedule.cronExpression : triggerTypeLabel(automation.trigger, t)}
        </Typography>
        {schedule ? (
          <Typography variant="caption" color="textDisabled">
            {schedule.timezone}
          </Typography>
        ) : null}
      </Box>
      {/* Status */}
      <Box component="td" sx={tdSx}>
        <AutomationStatusIndicator status={automation.status} variant="compact" />
      </Box>
      {/* Last run */}
      <Box component="td" sx={tdSx}>
        <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
          {lastRun ? (
            <Tooltip title={t(`automation.lastRun.${lastRun.status}`)}>
              <Box component="span">
                <RunStatusIcon status={lastRun.status} size={14} />
              </Box>
            </Tooltip>
          ) : null}
          <Typography variant="body2" color="textSecondary">
            {formatOptionalDate(lastRun?.finishedAt ?? null)}
          </Typography>
        </Box>
      </Box>
      {/* Next run */}
      <Box component="td" sx={tdSx}>
        <Typography variant="body2" color="textSecondary">
          {automation.status === "active" && automation.nextFireAt ? formatOptionalDate(automation.nextFireAt) : "—"}
        </Typography>
      </Box>
      {/* Actions — stop click propagation so row click doesn't fire */}
      <Box component="td" sx={{ ...tdSx, px: 0.5 }} onClick={(e) => e.stopPropagation()}>
        {isPending ? (
          <Box sx={{ width: 28, height: 28, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
            <CircularProgress size={14} />
          </Box>
        ) : (
          <Box component="span" className="automation-row-action">
            {canPause ? (
              <Tooltip title={t("automation.actions.pause")}>
                <IconButton onClick={handlePause} aria-label={t("automation.actions.pause")}>
                  <LuPause size={14} />
                </IconButton>
              </Tooltip>
            ) : null}
            {canResume ? (
              <Tooltip title={t("automation.actions.resume")}>
                <IconButton onClick={handleResume} aria-label={t("automation.actions.resume")}>
                  <LuPlay size={14} />
                </IconButton>
              </Tooltip>
            ) : null}
          </Box>
        )}
      </Box>
    </Box>
  );
}
