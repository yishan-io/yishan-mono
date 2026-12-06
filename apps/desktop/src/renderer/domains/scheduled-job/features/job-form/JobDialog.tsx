import { Box, Divider, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { sessionStore } from "@renderer/domains/session";
import { useProjects, workspaceStore } from "@renderer/domains/workspace";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { FormField } from "@renderer/ui/common/FormField";
import { ProjectIcon } from "@renderer/ui/project/ProjectIcon";
import type { Job } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCreateScheduledJob, useUpdateScheduledJob } from "../../hooks/useScheduledJobs";
import { AgentFields } from "./AgentFields";
import { PromptFields } from "./PromptFields";
import { ScheduleFields } from "./ScheduleFields";
import { useJobForm } from "./useJobForm";

const formGridSx = { display: "grid", gridTemplateColumns: { xs: "1fr", md: "1.6fr 1fr" }, columnGap: 3, rowGap: 2 };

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
  const activeProjectId = workspaceStore((state) => state.activeProjectId);
  const projects = useProjects();
  const form = useJobForm(job, activeProjectId ?? "");
  const { draft, update, timeoutMinutes } = form;
  const projectId = draft.projectId || projects[0]?.id || "";
  const createMutation = useCreateScheduledJob();
  const updateMutation = useUpdateScheduledJob(job?.id ?? "");
  const { isPending, error } = job ? updateMutation : createMutation;

  const canSubmit = Boolean(
    draft.name.trim() &&
      projectId &&
      draft.cronExpression.trim() &&
      draft.prompt.trim() &&
      timeoutMinutes !== null &&
      (job || daemonId),
  );
  const handleSubmit = () => {
    if (timeoutMinutes === null) return;
    const input = {
      name: draft.name.trim(),
      agentKind: draft.agentKind,
      cronExpression: draft.cronExpression.trim(),
      prompt: draft.prompt.trim(),
      timezone: draft.timezone.trim() || "UTC",
      timeoutSeconds: timeoutMinutes * 60,
    };
    if (job) {
      // An empty model clears the job's model: it runs the agent's default.
      updateMutation.mutate({ ...input, model: draft.model || null }, { onSuccess: onClose });
    } else if (daemonId) {
      // Scheduled jobs always run on this machine.
      createMutation.mutate(
        { ...input, model: draft.model || undefined, projectId, nodeId: daemonId },
        { onSuccess: onClose },
      );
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
      maxWidth="md"
      onSubmit={handleSubmit}
      onClose={onClose}
    >
      <Box sx={formGridSx}>
        <PromptFields form={form} disabled={isPending} />
        <Stack spacing={2}>
          <FormField label={t("scheduledJob.form.project")}>
            {({ labelId }) => (
              <TextField
                select
                fullWidth
                disabled={isPending || Boolean(job) || projects.length === 0}
                value={projectId}
                onChange={(event) => update({ projectId: event.target.value })}
                slotProps={{ select: { labelId } }}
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
            )}
          </FormField>
          <AgentFields form={form} disabled={isPending} />
          <Divider />
          <Typography
            variant="caption"
            sx={{ color: "text.disabled", fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase" }}
          >
            {t("scheduledJob.form.scheduleSection")}
          </Typography>
          <ScheduleFields form={form} disabled={isPending} />
        </Stack>
      </Box>
    </FormDialog>
  );
}
