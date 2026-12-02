import { Checkbox } from "@mui/material";
import { SettingsControlRow } from "./SettingsControlRow";

type SettingsCheckboxRowProps = {
  title: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (nextChecked: boolean) => void;
};

/**
 * Renders one standardized checkbox-based settings row.
 */
export function SettingsCheckboxRow({ title, description, checked, disabled, onChange }: SettingsCheckboxRowProps) {
  return (
    <SettingsControlRow
      title={title}
      description={description}
      control={
        <Checkbox
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          slotProps={{ input: { "aria-label": title } }}
        />
      }
    />
  );
}
