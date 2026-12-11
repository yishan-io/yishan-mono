import { Stack } from "@mui/material";
import { useTranslation } from "react-i18next";
import { MAX_MESSAGE_LENGTH, MAX_TITLE_LENGTH } from "../../triggers/triggerRules";
import { VariableTextField } from "./VariableTextField";
import type { AutomationForm } from "./useAutomationForm";

type Props = { form: AutomationForm; disabled: boolean };

/** The notification of a "Notify me" action: a title and a message, at least one, with the event's variables. */
export function NotifyFields({ form: { draft, update }, disabled }: Props) {
  const { t } = useTranslation();
  const trigger = { source: draft.triggerSource, type: draft.triggerType };

  return (
    <Stack spacing={2}>
      <VariableTextField
        label={t("automation.form.notifyTitle")}
        value={draft.notifyTitle}
        onChange={(notifyTitle) => update({ notifyTitle })}
        trigger={trigger}
        disabled={disabled}
        input={{ maxLength: MAX_TITLE_LENGTH }}
      />
      <VariableTextField
        label={t("automation.form.notifyMessage")}
        help={t("automation.form.notifyHelp")}
        value={draft.notifyMessage}
        onChange={(notifyMessage) => update({ notifyMessage })}
        trigger={trigger}
        disabled={disabled}
        input={{ rows: { min: 4, max: 10 }, maxLength: MAX_MESSAGE_LENGTH }}
      />
    </Stack>
  );
}
