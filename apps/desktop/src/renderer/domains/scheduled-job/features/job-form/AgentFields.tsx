import { Box, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { ModelSelect } from "@renderer/domains/model";
import { useTranslation } from "react-i18next";
import { MAX_TIMEOUT_MINUTES, isScheduledJobAgent } from "../../schedule/scheduledJobScheduleRules";
import type { JobForm } from "./useJobForm";
import { useScheduledJobAgents } from "./useScheduledJobAgents";

type Props = { form: JobForm; disabled: boolean };

/** Which agent runs the job, with which model, and for how long at most. */
export function AgentFields({ form: { draft, update, timeoutMinutes }, disabled }: Props) {
  const { t } = useTranslation();
  // With one agent to run, there is nothing to choose.
  const agents = useScheduledJobAgents(draft.agentKind);
  // Models are listed for the agents a new job can pick; an older job's agent keeps its saved model.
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
            slotProps={{ select: { SelectDisplayProps: { "aria-label": t("scheduledJob.form.agent") } } }}
            // Each agent has its own models: another agent starts from its default.
            onChange={(event) => update({ agentKind: event.target.value, model: "" })}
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
        <Box>
          <Typography variant="body2" sx={{ color: "text.secondary", mb: 0.75 }}>
            {t("scheduledJob.form.model")}
          </Typography>
          <ModelSelect
            fullWidth
            agent={modelAgent}
            value={draft.model}
            emptyLabel={t("scheduledJob.form.defaultModel")}
            disabled={disabled}
            onChange={(model) => update({ model })}
            field={{ label: t("scheduledJob.form.model") }}
          />
        </Box>
      ) : null}
      <Box>
        <Typography variant="body2" sx={{ color: "text.secondary", mb: 0.75 }}>
          {t("scheduledJob.form.timeout")}
        </Typography>
        <TextField
          fullWidth
          disabled={disabled}
          value={draft.timeoutMinutes}
          onChange={(event) => update({ timeoutMinutes: event.target.value })}
          error={timeoutMinutes === null}
          helperText={
            timeoutMinutes === null ? t("scheduledJob.form.timeoutInvalid", { max: MAX_TIMEOUT_MINUTES }) : null
          }
          slotProps={{ htmlInput: { inputMode: "numeric", "aria-label": t("scheduledJob.form.timeout") } }}
        />
      </Box>
    </Stack>
  );
}
