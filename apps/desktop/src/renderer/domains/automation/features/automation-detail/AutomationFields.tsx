import { Box, Stack, Typography } from "@mui/material";
import { useProject } from "@renderer/domains/workspace";
import { AutomationStatusIndicator } from "@renderer/ui/automation/AutomationStatusIndicator";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { ProjectLabel } from "@renderer/ui/project/ProjectLabel";
import type { Automation } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { describeCronExpression } from "../../schedule/scheduleDisplay";
import { triggerTypeLabel } from "../../triggers/triggerDisplay";
import { ActionSummaryFields } from "./ActionSummaryFields";
import { FieldRow } from "./FieldRow";
import { GitHubFilterRows } from "./GitHubFilterRows";
import { WebhookFilterRows } from "./WebhookFilterRows";

type Props = {
  automation: Automation;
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

/** Renders the read-only detail fields for one automation: its trigger, then the agent run it starts. */
export function AutomationFields({ automation }: Props) {
  const { t } = useTranslation();
  const project = useProject(automation.projectId);
  const { source, schedule, filters } = automation.trigger;
  return (
    <Box sx={{ height: "100%", overflow: "auto", px: 3, py: 2 }}>
      {/* No rules between the rows: the grey labels in one column part them. */}
      <Stack spacing={0.25} sx={{ maxWidth: 720 }}>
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
          <Typography variant="body2">{triggerTypeLabel(automation.trigger, t)}</Typography>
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

        {source === "webhook" && filters ? <WebhookFilterRows filters={filters} /> : null}
        {source === "github" ? <GitHubFilterRows automation={automation} /> : null}

        <ActionSummaryFields action={automation.action} />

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
      </Stack>
    </Box>
  );
}
