import { Box, Divider, Stack, Typography } from "@mui/material";
import { useProject } from "@renderer/domains/workspace";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { ProjectLabel } from "@renderer/ui/project/ProjectLabel";

import { AutomationStatusIndicator } from "@renderer/ui/automation/AutomationStatusIndicator";
import type { Automation } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { describeCronExpression } from "../../schedule/scheduleDisplay";

type Props = {
  automation: Automation;
};

type FieldRowProps = { label: string; children: React.ReactNode };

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

/** Renders one labelled field row in the detail view. */
function FieldRow({ label, children }: FieldRowProps) {
  return (
    <Box sx={{ display: "flex", gap: 2, py: 1, alignItems: "flex-start" }}>
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          minWidth: 120,
          flexShrink: 0,
          pt: 0.1,
        }}
      >
        {label}
      </Typography>
      <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>
    </Box>
  );
}

/** Renders the read-only detail fields for one automation: its trigger, then the agent run it starts. */
export function AutomationFields({ automation }: Props) {
  const { t } = useTranslation();
  const project = useProject(automation.projectId);
  const schedule = automation.trigger.schedule;
  const agentRun = automation.action.agentRun;
  return (
    <Box sx={{ height: "100%", overflow: "auto", px: 2.5, py: 1.5 }}>
      <Stack divider={<Divider sx={{ borderStyle: "dashed" }} />}>
        <FieldRow label={t("automation.detail.fields.name")}>
          <Typography variant="body2">{automation.name}</Typography>
        </FieldRow>

        <FieldRow label={t("automation.detail.fields.status")}>
          <AutomationStatusIndicator status={automation.status} />
        </FieldRow>

        <FieldRow label={t("automation.detail.fields.project")}>
          {project ? (
            <ProjectLabel name={project.name} icon={project.icon} color={project.color} />
          ) : (
            <Typography variant="body2" color="textDisabled">
              —
            </Typography>
          )}
        </FieldRow>

        <FieldRow label={t("automation.detail.fields.trigger")}>
          <Typography variant="body2">
            {t(`automation.trigger.${automation.trigger.source}`, { defaultValue: automation.trigger.type })}
          </Typography>
        </FieldRow>

        {schedule ? (
          <>
            <FieldRow label={t("automation.detail.fields.cronExpression")}>
              <Box>
                <Typography variant="body2" sx={{ fontFamily: MONO_FONT_FAMILY }}>
                  {schedule.cronExpression}
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  {describeCronExpression(schedule.cronExpression, t)}
                </Typography>
              </Box>
            </FieldRow>
            <FieldRow label={t("automation.detail.fields.timezone")}>
              <Typography variant="body2">{schedule.timezone}</Typography>
            </FieldRow>
            <FieldRow label={t("automation.form.catchUpLabel")}>
              <Typography variant="body2">{t(`automation.form.catchUp.${schedule.catchUp}`)}</Typography>
            </FieldRow>
          </>
        ) : null}

        {agentRun?.model ? (
          <FieldRow label={t("automation.detail.fields.model")}>
            <Typography variant="body2">{agentRun.model}</Typography>
          </FieldRow>
        ) : null}

        {agentRun?.command ? (
          <FieldRow label={t("automation.detail.fields.command")}>
            <Typography variant="body2" sx={{ fontFamily: MONO_FONT_FAMILY }}>
              {agentRun.command}
            </Typography>
          </FieldRow>
        ) : null}

        <FieldRow label={t("automation.detail.fields.createdAt")}>
          <Typography variant="body2" color="textSecondary">
            {formatOptionalDate(automation.createdAt)}
          </Typography>
        </FieldRow>

        <FieldRow label={t("automation.detail.fields.updatedAt")}>
          <Typography variant="body2" color="textSecondary">
            {formatOptionalDate(automation.updatedAt)}
          </Typography>
        </FieldRow>

        <FieldRow label={t("automation.detail.fields.prompt")}>
          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
            }}
          >
            {agentRun?.prompt ?? "—"}
          </Typography>
        </FieldRow>
      </Stack>
    </Box>
  );
}
