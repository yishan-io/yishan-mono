import { Box, TextField } from "@mui/material";
import { FieldLabel } from "@renderer/ui/common/FieldLabel";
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
    <Box>
      <Box sx={{ display: "flex", gap: 2 }}>
        {fields.map(({ key, value, label }) => (
          <Box key={key} sx={{ flex: 1 }}>
            <FieldLabel>{label}</FieldLabel>
            <TextField
              fullWidth
              size="small"
              value={value}
              placeholder={t("settings.customize.agents.dialogs.noLimit")}
              onChange={(event) => onChange({ [key]: toLimit(event.target.value) })}
              slotProps={{ htmlInput: { "aria-label": label, inputMode: "numeric" } }}
            />
          </Box>
        ))}
      </Box>
      <Box component="p" sx={{ m: 0, mt: 0.5, fontSize: "0.75rem", color: "text.secondary" }}>
        {t("settings.customize.agents.dialogs.limitsHelp")}
      </Box>
    </Box>
  );
}

/** Keeps a positive whole number; anything else is no limit. */
function toLimit(text: string): string {
  const count = Number(text.replace(/\D/g, ""));
  return count > 0 ? String(count) : "";
}
