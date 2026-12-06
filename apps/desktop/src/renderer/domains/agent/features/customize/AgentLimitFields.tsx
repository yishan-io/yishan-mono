import { Box, Stack, TextField, Typography } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { useTranslation } from "react-i18next";

type Limits = { maxTurns: string; timeoutSeconds: string };

type AgentLimitFieldsProps = Limits & {
  onChange: (change: Partial<Limits>) => void;
};

/** A run's limits: the most turns and seconds it may take. Both are optional; empty is no limit. */
export function AgentLimitFields({ maxTurns, timeoutSeconds, onChange }: AgentLimitFieldsProps) {
  const { t } = useTranslation();
  const fields = [
    { key: "maxTurns", value: maxTurns, label: t("settings.customize.agents.dialogs.maxTurnsLabel") },
    { key: "timeoutSeconds", value: timeoutSeconds, label: t("settings.customize.agents.dialogs.timeoutLabel") },
  ] as const;

  return (
    <Stack spacing={0.75}>
      <Box sx={{ display: "flex", gap: 2 }}>
        {fields.map(({ key, value, label }) => (
          <Box key={key} sx={{ flex: 1 }}>
            <FormField label={label}>
              {({ id }) => (
                <TextField
                  id={id}
                  fullWidth
                  value={value}
                  placeholder={t("settings.customize.agents.dialogs.noLimit")}
                  onChange={(event) => onChange({ [key]: toLimit(event.target.value) })}
                  slotProps={{ htmlInput: { inputMode: "numeric" } }}
                />
              )}
            </FormField>
          </Box>
        ))}
      </Box>
      <Typography variant="caption" color="textSecondary">
        {t("settings.customize.agents.dialogs.limitsHelp")}
      </Typography>
    </Stack>
  );
}

/** Keeps a positive whole number; anything else is no limit. */
function toLimit(text: string): string {
  const count = Number(text.replace(/\D/g, ""));
  return count > 0 ? String(count) : "";
}
