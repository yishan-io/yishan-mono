import { MenuItem, TextField, Typography } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { useTranslation } from "react-i18next";
import { ACTION_KINDS, isActionKind } from "../../triggers/triggerRules";
import { AgentFields } from "./AgentFields";
import { DelegateFields } from "./DelegateFields";
import { actionProblem } from "./automationValidation";
import type { AutomationForm } from "./useAutomationForm";

type Props = { form: AutomationForm; disabled: boolean };

/** What the automation does: the kind of action, then the settings of that kind (the texts are on the left). */
export function ActionFields({ form, disabled }: Props) {
  const { t } = useTranslation();
  const { draft, update } = form;
  const known = isActionKind(draft.actionKind);

  return (
    <>
      <FormField label={t("automation.form.action")}>
        {({ labelId }) => (
          <TextField
            select
            fullWidth
            disabled={disabled}
            value={draft.actionKind}
            onChange={(event) => update({ actionKind: event.target.value })}
            slotProps={{ select: { labelId } }}
          >
            {ACTION_KINDS.map((kind) => (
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
      {draft.actionKind === "notify" ? <ActionProblem problemKey={actionProblem(draft)} /> : null}
      {known ? null : (
        <Typography variant="caption" color="textSecondary">
          {t("automation.form.unsupportedAction")}
        </Typography>
      )}
    </>
  );
}

/** Says what the action still needs, when it needs something. */
function ActionProblem({ problemKey }: { problemKey: string | null }) {
  const { t } = useTranslation();
  return problemKey ? (
    <Typography variant="caption" color="textSecondary">
      {t(problemKey)}
    </Typography>
  ) : null;
}
