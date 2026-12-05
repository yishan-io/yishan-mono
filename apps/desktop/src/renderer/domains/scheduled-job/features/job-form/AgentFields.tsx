import { Box, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { ModelSelect } from "@renderer/domains/model";
import { useTranslation } from "react-i18next";
import {
  MAX_TIMEOUT_MINUTES,
  SCHEDULED_JOB_AGENTS,
  isScheduledJobAgent,
} from "../../schedule/scheduledJobScheduleRules";
import type { JobForm } from "./useJobForm";

type Props = { form: JobForm; disabled: boolean };

/** Which agent runs the job, with which model, and for how long at most. */
export function AgentFields({ form: { draft, update, timeoutMinutes }, disabled }: Props) {
  const { t } = useTranslation();
  // A job saved with another agent keeps it listed, so editing it does not change it silently; with one
  // agent to run, there is nothing to choose.
  const agents: readonly string[] = isScheduledJobAgent(draft.agentKind)
    ? SCHEDULED_JOB_AGENTS
    : [...SCHEDULED_JOB_AGENTS, draft.agentKind];
  const modelAgent = isScheduledJobAgent(draft.agentKind) ? draft.agentKind : null;

  return (
    <Stack spacing={1.25}>
      {agents.length > 1 ? (
        <Box>
          <Typography variant="body2" sx={{ color: "text.secondary", mb: 0.75 }}>
            {t("scheduledJob.form.agent")}
          </Typography>
          <TextField
            select
            fullWidth
            disabled={disabled}
            value={draft.agentKind}
            onChange={(event) => update({ agentKind: event.target.value })}
          >
            {agents.map((agent) => (
              <MenuItem key={agent} value={agent}>
                {t(`scheduledJob.form.agents.${agent}`, { defaultValue: agent })}
              </MenuItem>
            ))}
          </TextField>
        </Box>
      ) : null}
      {modelAgent ? (
        <ModelSelect
          agent={modelAgent}
          fullWidth
          value={draft.model}
          emptyLabel={t("scheduledJob.form.defaultModel")}
          disabled={disabled}
          onChange={(model) => update({ model })}
        />
      ) : null}
      <TextField
        fullWidth
        disabled={disabled}
        label={t("scheduledJob.form.timeout")}
        value={draft.timeoutMinutes}
        onChange={(event) => update({ timeoutMinutes: event.target.value })}
        error={timeoutMinutes === null}
        helperText={
          timeoutMinutes === null ? t("scheduledJob.form.timeoutInvalid", { max: MAX_TIMEOUT_MINUTES }) : null
        }
        slotProps={{ htmlInput: { inputMode: "numeric" } }}
      />
    </Stack>
  );
}
