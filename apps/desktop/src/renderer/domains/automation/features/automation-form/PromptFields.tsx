import { Stack, TextField } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { useTranslation } from "react-i18next";
import { MAX_PROMPT_LENGTH } from "../../triggers/triggerRules";
import { VariableTextField } from "./VariableTextField";
import type { AutomationForm } from "./useAutomationForm";

type Props = { form: AutomationForm; disabled: boolean };

/** Name of an automation, then the prompt its action takes. */
export function PromptFields({ form, disabled }: Props) {
  const { t } = useTranslation();
  const { draft, update } = form;
  const trigger = { source: draft.triggerSource, type: draft.triggerType };

  return (
    <Stack spacing={2}>
      <FormField label={t("automation.form.name")}>
        {({ id }) => (
          <TextField
            id={id}
            autoFocus
            fullWidth
            disabled={disabled}
            value={draft.name}
            onChange={(event) => update({ name: event.target.value })}
            placeholder={t("automation.form.namePlaceholder")}
          />
        )}
      </FormField>
      {draft.actionKind === "agent_run" || draft.actionKind === "delegate" ? (
        <VariableTextField
          label={t("automation.form.prompt")}
          help={
            draft.actionKind === "agent_run"
              ? t("automation.form.runbookHint")
              : t("automation.form.delegatePromptHint")
          }
          value={draft.prompt}
          onChange={(prompt) => update({ prompt })}
          trigger={trigger}
          disabled={disabled}
          input={{
            placeholder: t("automation.form.promptPlaceholder"),
            rows: { min: 18, max: 24 },
            maxLength: MAX_PROMPT_LENGTH,
          }}
        />
      ) : null}
    </Stack>
  );
}
