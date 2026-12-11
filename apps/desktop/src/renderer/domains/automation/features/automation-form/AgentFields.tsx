import { Stack, TextField } from "@mui/material";
import { ModelSelect } from "@renderer/domains/model";
import { AgentSelect } from "@renderer/ui/agent/AgentSelect";
import { FormField } from "@renderer/ui/common/FormField";
import { useTranslation } from "react-i18next";
import { MAX_TIMEOUT_MINUTES, isAutomationAgent } from "../../schedule/scheduleRules";
import { useAutomationAgents } from "./useAutomationAgents";
import type { AutomationForm } from "./useAutomationForm";

type Props = {
  form: AutomationForm;
  disabled: boolean;
  /** A run-agent action also takes a timeout; a delegated agent runs in its own workspace without one. */
  withTimeout?: boolean;
};

/** Which agent runs the automation, with which model, and for how long at most. */
export function AgentFields({ form: { draft, update, timeoutMinutes }, disabled, withTimeout = true }: Props) {
  const { t } = useTranslation();
  // With one agent to run, there is nothing to choose.
  const agents = useAutomationAgents(draft.agentKind);
  // Models are listed for the agents a new automation can pick; an older one keeps its saved model.
  const modelAgent = isAutomationAgent(draft.agentKind) ? draft.agentKind : null;

  return (
    <Stack spacing={2}>
      {agents.length > 1 ? (
        <FormField label={t("automation.form.agent")}>
          {({ labelId }) => (
            <AgentSelect
              labelId={labelId}
              agents={agents}
              value={draft.agentKind}
              disabled={disabled}
              // Each agent has its own models: another agent starts from its default.
              onChange={(agentKind) => update({ agentKind, model: "" })}
            />
          )}
        </FormField>
      ) : null}
      {modelAgent ? (
        <FormField label={t("automation.form.model")}>
          <ModelSelect
            fullWidth
            agent={modelAgent}
            value={draft.model}
            emptyLabel={t("automation.form.defaultModel")}
            disabled={disabled}
            onChange={(model) => update({ model })}
            field={{ label: t("automation.form.model") }}
          />
        </FormField>
      ) : null}
      {withTimeout ? (
        <FormField
          label={t("automation.form.timeout")}
          error={timeoutMinutes === null ? t("automation.form.timeoutInvalid", { max: MAX_TIMEOUT_MINUTES }) : null}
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
      ) : null}
    </Stack>
  );
}
