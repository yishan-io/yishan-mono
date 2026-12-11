import { MenuItem, TextField, Typography } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { useTranslation } from "react-i18next";
import { actionKindsFor, isActionKind } from "../../triggers/triggerRules";
import { AgentFields } from "./AgentFields";
import { DelegateFields } from "./DelegateFields";
import type { AutomationForm } from "./useAutomationForm";

type Props = { form: AutomationForm; disabled: boolean };

/** What the automation does: the kind of action, then the settings of that kind (the prompt is on the left). */
export function ActionFields({ form, disabled }: Props) {
  const { t } = useTranslation();
  const { draft, update } = form;
  const known = isActionKind(draft.actionKind);
  const kinds = actionKindsFor(draft.triggerSource);

  return (
    <>
      <FormField label={t("automation.form.action")}>
        {({ labelId }) => (
          <TextField
            select
            fullWidth
            // Nothing to pick when the trigger can only start the chosen action.
            disabled={disabled || (kinds.length === 1 && kinds[0] === draft.actionKind)}
            value={draft.actionKind}
            onChange={(event) => update({ actionKind: event.target.value })}
            slotProps={{ select: { labelId } }}
          >
            {kinds.map((kind) => (
              <MenuItem key={kind} value={kind}>
                {t(`automation.action.kind.${kind}`)}
              </MenuItem>
            ))}
            {known ? null : (
              <MenuItem value={draft.actionKind} disabled>
                {t("automation.action.unsupported", { name: draft.actionKind })}
              </MenuItem>
            )}
          </TextField>
        )}
      </FormField>
      {draft.actionKind === "agent_run" ? <AgentFields form={form} disabled={disabled} /> : null}
      {draft.actionKind === "delegate" ? <DelegateFields form={form} disabled={disabled} /> : null}
      {known ? null : (
        <Typography variant="caption" color="textSecondary">
          {t("automation.form.unsupportedAction")}
        </Typography>
      )}
    </>
  );
}
