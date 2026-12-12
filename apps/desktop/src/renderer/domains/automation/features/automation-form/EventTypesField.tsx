import { FormField } from "@renderer/ui/common/FormField";
import { useTranslation } from "react-i18next";
import { useWebhookRecentTypesQuery } from "../../hooks/useWebhooks";
import { MAX_FILTER_VALUE_LENGTH } from "../../triggers/triggerRules";
import { ValuesInput } from "../values/ValuesInput";

type Props = {
  /** The chosen webhooks; the types they received lately are offered. */
  hookIds: string[];
  value: string[];
  disabled: boolean;
  onChange: (eventTypes: string[]) => void;
};

/** The event types a webhook trigger is limited to: typed, or picked from those received lately. None means all. */
export function EventTypesField({ hookIds, value, disabled, onChange }: Props) {
  const { t } = useTranslation();
  const recentTypes = useWebhookRecentTypesQuery(hookIds).data ?? [];

  return (
    <FormField label={t("automation.form.eventTypes")} help={t("automation.form.eventTypesHelp")}>
      {({ id }) => (
        <ValuesInput
          id={id}
          value={value}
          disabled={disabled}
          options={recentTypes}
          placeholder={t("automation.form.eventTypesPlaceholder")}
          maxLength={MAX_FILTER_VALUE_LENGTH}
          onChange={onChange}
        />
      )}
    </FormField>
  );
}
