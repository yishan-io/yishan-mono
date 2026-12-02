import { Box, Divider, Stack, Typography } from "@mui/material";
import { useProjects } from "@renderer/domains/workspace";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { ProjectIcon } from "@renderer/ui/project/ProjectIcon";

import { JobStatusIndicator } from "@renderer/ui/scheduled-job/JobStatusIndicator";
import type { Job } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";
import { describeCronExpression } from "../../schedule/scheduledJobScheduleDisplay";

type Props = {
  job: Job;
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

/** Renders the read-only detail fields for one scheduled job. */
export function JobFields({ job }: Props) {
  const { t } = useTranslation();
  const project = useProjects().find((workspaceProject) => workspaceProject.id === job.projectId);
  return (
    <Box sx={{ height: "100%", overflow: "auto", px: 2.5, py: 1.5 }}>
      <Stack divider={<Divider sx={{ borderStyle: "dashed" }} />}>
        <FieldRow label={t("scheduledJob.detail.fields.name")}>
          <Typography variant="body2">{job.name}</Typography>
        </FieldRow>

        <FieldRow label={t("scheduledJob.detail.fields.status")}>
          <JobStatusIndicator status={job.status} />
        </FieldRow>

        <FieldRow label={t("scheduledJob.detail.fields.project")}>
          {project ? (
            <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.75 }}>
              <ProjectIcon icon={project.icon} color={project.color} />
              <Typography variant="body2">{project.name}</Typography>
            </Box>
          ) : (
            <Typography variant="body2" color="textDisabled">
              —
            </Typography>
          )}
        </FieldRow>

        <FieldRow label={t("scheduledJob.detail.fields.cronExpression")}>
          <Box>
            <Typography variant="body2" sx={{ fontFamily: MONO_FONT_FAMILY }}>
              {job.cronExpression}
            </Typography>
            <Typography variant="caption" color="textSecondary">
              {describeCronExpression(job.cronExpression, t)}
            </Typography>
          </Box>
        </FieldRow>

        <FieldRow label={t("scheduledJob.detail.fields.timezone")}>
          <Typography variant="body2">{job.timezone}</Typography>
        </FieldRow>

        {job.model ? (
          <FieldRow label={t("scheduledJob.detail.fields.model")}>
            <Typography variant="body2">{job.model}</Typography>
          </FieldRow>
        ) : null}

        {job.command ? (
          <FieldRow label={t("scheduledJob.detail.fields.command")}>
            <Typography variant="body2" sx={{ fontFamily: MONO_FONT_FAMILY }}>
              {job.command}
            </Typography>
          </FieldRow>
        ) : null}

        <FieldRow label={t("scheduledJob.detail.fields.createdAt")}>
          <Typography variant="body2" color="textSecondary">
            {formatOptionalDate(job.createdAt)}
          </Typography>
        </FieldRow>

        <FieldRow label={t("scheduledJob.detail.fields.updatedAt")}>
          <Typography variant="body2" color="textSecondary">
            {formatOptionalDate(job.updatedAt)}
          </Typography>
        </FieldRow>

        <FieldRow label={t("scheduledJob.detail.fields.prompt")}>
          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
            }}
          >
            {job.prompt}
          </Typography>
        </FieldRow>
      </Stack>
    </Box>
  );
}
