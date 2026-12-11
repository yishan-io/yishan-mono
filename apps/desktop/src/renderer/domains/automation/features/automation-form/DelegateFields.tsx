import { Stack, TextField } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { useTranslation } from "react-i18next";
import { DEFAULT_SOURCE_BRANCH, MAX_BRANCH_LENGTH } from "../../triggers/triggerRules";
import { AgentFields } from "./AgentFields";
import type { AutomationForm } from "./useAutomationForm";

type Props = { form: AutomationForm; disabled: boolean };

/** A "Delegate to a new workspace" action: the agent and model, and the branch the new workspace starts from. */
export function DelegateFields({ form, disabled }: Props) {
  const { t } = useTranslation();
  const { draft, update } = form;

  return (
    <Stack spacing={2}>
      <AgentFields form={form} disabled={disabled} withTimeout={false} />
      <FormField label={t("automation.form.sourceBranch")} help={t("automation.form.sourceBranchHelp")}>
        {({ id }) => (
          <TextField
            id={id}
            fullWidth
            disabled={disabled}
            value={draft.sourceBranch}
            onChange={(event) => update({ sourceBranch: event.target.value })}
            placeholder={DEFAULT_SOURCE_BRANCH}
            slotProps={{ htmlInput: { maxLength: MAX_BRANCH_LENGTH } }}
          />
        )}
      </FormField>
    </Stack>
  );
}
