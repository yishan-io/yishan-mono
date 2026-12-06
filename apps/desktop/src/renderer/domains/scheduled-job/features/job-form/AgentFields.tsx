import { MenuItem, Stack, TextField } from "@mui/material";
import { ModelSelect } from "@renderer/domains/model";
import { FormField } from "@renderer/ui/common/FormField";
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
    <Stack spacing={2}>
      {agents.length > 1 ? (
        <FormField label={t("scheduledJob.form.agent")}>
          {({ labelId }) => (
            <TextField
              select
              fullWidth
              disabled={disabled}
              value={draft.agentKind}
              slotProps={{ select: { labelId } }}
              // Each agent has its own models: another agent starts from its default.
              onChange={(event) => update({ agentKind: event.target.value, model: "" })}
            >
              {agents.map((agent) => (
                <MenuItem key={agent} value={agent}>
                  {t(`scheduledJob.form.agents.${agent}`, { defaultValue: agent })}
                </MenuItem>
              ))}
            </TextField>
          )}
        </FormField>
      ) : null}
      {modelAgent ? (
        <FormField label={t("scheduledJob.form.model")}>
          <ModelSelect
            fullWidth
            agent={modelAgent}
            value={draft.model}
            emptyLabel={t("scheduledJob.form.defaultModel")}
            disabled={disabled}
            onChange={(model) => update({ model })}
            field={{ label: t("scheduledJob.form.model") }}
          />
        </FormField>
      ) : null}
      <FormField
        label={t("scheduledJob.form.timeout")}
        error={timeoutMinutes === null ? t("scheduledJob.form.timeoutInvalid", { max: MAX_TIMEOUT_MINUTES }) : null}
      >
        {({ id }) => (
          <TextField
            id={id}
            fullWidth
            disabled={disabled}
            value={draft.timeoutMinutes}
            onChange={(event) => update({ timeoutMinutes: event.target.value })}
            error={timeoutMinutes === null}
            slotProps={{ htmlInput: { inputMode: "numeric" } }}
          />
        )}
      </FormField>
    </Stack>
  );
}
