import { Box, Divider, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { sessionStore } from "@renderer/domains/session";
import { useProjects, workspaceSelectionStore } from "@renderer/domains/workspace";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { ProjectIcon } from "@renderer/ui/project/ProjectIcon";
import type { Job } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCreateScheduledJob, useUpdateScheduledJob } from "../../hooks/useScheduledJobs";
import { SCHEDULED_JOB_AGENT_KIND } from "../../schedule/scheduledJobScheduleRules";
import { PromptFields } from "./PromptFields";
import { ScheduleFields } from "./ScheduleFields";
import { useJobForm } from "./useJobForm";

const formGridSx = { display: "grid", gridTemplateColumns: { xs: "1fr", md: "1.8fr 1fr" }, gap: 2 };

type Props = {
  /** The job to edit; absent creates a new one. */
  job?: Job;
  open: boolean;
  onClose: () => void;
};

/** Creates a scheduled job or edits `job`. Each opening starts from a fresh draft. */
export function JobDialog(props: Props) {
  const { open } = props;
  const [session, setSession] = useState({ open, id: 0 });
  if (session.open !== open) setSession({ open, id: open ? session.id + 1 : session.id });
  useDialogRegistration(open);

  return <JobDialogForm key={session.id} {...props} />;
}

function JobDialogForm({ job, open, onClose }: Props) {
  const { t } = useTranslation();
  const daemonId = sessionStore((state) => state.daemonId);
  const activeProjectId = workspaceSelectionStore((state) => state.activeProjectId);
  const projects = useProjects();
  const form = useJobForm(job, activeProjectId ?? "");
  const { draft, update } = form;
  const projectId = draft.projectId || projects[0]?.id || "";
  const createMutation = useCreateScheduledJob();
  const updateMutation = useUpdateScheduledJob(job?.id ?? "");
  const { isPending, error } = job ? updateMutation : createMutation;

  const canSubmit = Boolean(
    draft.name.trim() && projectId && draft.cronExpression.trim() && draft.prompt.trim() && (job || daemonId),
  );
  const handleSubmit = () => {
    const input = {
      name: draft.name.trim(),
      // Only Pi is supported: editing a legacy job rewrites its agent kind to pi deliberately.
      agentKind: SCHEDULED_JOB_AGENT_KIND,
      cronExpression: draft.cronExpression.trim(),
      prompt: draft.prompt.trim(),
      timezone: draft.timezone.trim() || "UTC",
    };
    if (job) {
      updateMutation.mutate(input, { onSuccess: onClose });
    } else if (daemonId) {
      // Scheduled jobs always run on this machine.
      createMutation.mutate({ ...input, projectId, nodeId: daemonId }, { onSuccess: onClose });
    }
  };

  return (
    <FormDialog
      open={open}
      title={job ? t("scheduledJob.edit.title") : t("scheduledJob.form.title")}
      error={error ? getErrorMessage(error) : null}
      submitLabel={job ? t("scheduledJob.edit.save") : t("scheduledJob.form.submit")}
      canSubmit={canSubmit}
      busy={isPending}
      maxWidth="lg"
      onSubmit={handleSubmit}
      onClose={onClose}
    >
      <Box sx={formGridSx}>
        <PromptFields form={form} disabled={isPending} />
        <Stack spacing={1.5} sx={{ p: 0.5 }}>
          <Box>
            <Typography variant="body2" sx={{ color: "text.secondary", mb: 0.75 }}>
              {t("scheduledJob.form.project")}
            </Typography>
            <TextField
              select
              fullWidth
              disabled={isPending || Boolean(job) || projects.length === 0}
              value={projectId}
              onChange={(event) => update({ projectId: event.target.value })}
            >
              {projects.map((project) => (
                <MenuItem key={project.id} value={project.id}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <ProjectIcon icon={project.icon} color={project.color} />
                    {project.name}
                  </Box>
                </MenuItem>
              ))}
            </TextField>
          </Box>
          <Divider />
          <Typography variant="body2" sx={{ color: "text.secondary", fontWeight: 600 }}>
            {t("scheduledJob.form.scheduleSection")}
          </Typography>
          <ScheduleFields form={form} disabled={isPending} />
        </Stack>
      </Box>
    </FormDialog>
  );
}
