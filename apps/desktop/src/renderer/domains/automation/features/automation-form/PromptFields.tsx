import { Box, Stack, TextField } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { VariableMenu } from "./VariableMenu";
import type { AutomationForm } from "./useAutomationForm";

type Props = { form: AutomationForm; disabled: boolean };

/** Name and prompt of an automation; the prompt can take the trigger's event variables. */
export function PromptFields({ form: { draft, update }, disabled }: Props) {
  const { t } = useTranslation();
  const promptRef = useRef<HTMLTextAreaElement>(null);

  // Puts the variable where the caret is, or at the end.
  const insertVariable = (variable: string) => {
    const input = promptRef.current;
    const start = input?.selectionStart ?? draft.prompt.length;
    const end = input?.selectionEnd ?? start;
    update({ prompt: draft.prompt.slice(0, start) + variable + draft.prompt.slice(end) });
  };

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
      <FormField label={t("automation.form.prompt")} help={t("automation.form.runbookHint")}>
        {({ id }) => (
          <TextField
            id={id}
            inputRef={promptRef}
            fullWidth
            multiline
            minRows={18}
            maxRows={24}
            disabled={disabled}
            value={draft.prompt}
            onChange={(event) => update({ prompt: event.target.value })}
            placeholder={t("automation.form.promptPlaceholder")}
          />
        )}
      </FormField>
      <Box>
        <VariableMenu triggerSource="schedule" disabled={disabled} onInsert={insertVariable} />
      </Box>
    </Stack>
  );
}
