import { Autocomplete, TextField } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useWebhookRecentTypesQuery } from "../../hooks/useWebhooks";
import { MAX_EVENT_TYPE_LENGTH } from "../../triggers/triggerRules";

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
  const [typed, setTyped] = useState("");
  const recentTypes = useWebhookRecentTypesQuery(hookIds).data ?? [];
  const change = (types: string[]) => onChange([...new Set(types.map((type) => type.trim()).filter(Boolean))]);

  return (
    <FormField label={t("automation.form.eventTypes")} help={t("automation.form.eventTypesHelp")}>
      {({ id }) => (
        <Autocomplete
          id={id}
          multiple
          freeSolo
          filterSelectedOptions
          disabled={disabled}
          options={recentTypes}
          value={value}
          inputValue={typed}
          onInputChange={(_event, text) => setTyped(text)}
          onChange={(_event, types) => change(types)}
          // Text left in the field is a type too: dropping it would start the automation on every request.
          onBlur={() => {
            if (typed.trim()) change([...value, typed]);
            setTyped("");
          }}
          renderInput={(params) => (
            <TextField
              {...params}
              placeholder={value.length === 0 ? t("automation.form.eventTypesPlaceholder") : undefined}
              slotProps={{
                ...params.slotProps,
                htmlInput: { ...params.slotProps.htmlInput, maxLength: MAX_EVENT_TYPE_LENGTH },
              }}
            />
          )}
        />
      )}
    </FormField>
  );
}
