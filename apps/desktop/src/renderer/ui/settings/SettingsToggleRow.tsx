import { Box, Switch } from "@mui/material";
import { SettingsControlRow } from "./SettingsControlRow";

type SettingsToggleRowProps = {
  title: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (nextChecked: boolean) => void;
};

/**
 * Renders one standardized switch-based settings row.
 */
export function SettingsToggleRow({ title, description, checked, disabled, onChange }: SettingsToggleRowProps) {
  return (
    <Box sx={{ py: 0 }}>
      <SettingsControlRow
        title={title}
        description={description}
        control={
          <Switch
            checked={checked}
            disabled={disabled}
            onChange={(event) => onChange(event.target.checked)}
            slotProps={{ input: { "aria-label": title, role: "switch" } }}
          />
        }
      />
    </Box>
  );
}
